const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
tg?.disableVerticalSwipes?.();
tg?.setHeaderColor?.('#0b0610'); tg?.setBackgroundColor?.('#0b0610');
const app = document.getElementById('app'), overlay = document.getElementById('overlay'), toastEl = document.getElementById('toast');
const dev = new URLSearchParams(location.search).get('user') || 'tester';
const seen = new Set(store.get('gwms-seen')), found = new Set(store.get('gwms-pages'));
let state, reward = null, selected = null, busy = false, started = false, toastTimer;

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? n[k] = v : v !== false && n.setAttribute(k, v === true ? '' : v);
  n.append(...kids.filter(x => x != null && x !== false));
  return n;
};
const toast = t => { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.hidden = true, 2600); };

async function api(path, data) {
  if (busy) return null;
  busy = true;
  try {
    const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Init-Data': tg?.initData || '', 'X-Dev-User': dev }, body: JSON.stringify(data || {}), signal: AbortSignal.timeout(10000) });
    const j = await r.json();
    if (!r.ok) { gate(j); return null; }
    state = j.state; if (j.reward) reward = j.reward;
    return j;
  } catch { toast('Нет связи. Попробуй ещё раз.'); return null; }
  finally { busy = false; }
}
function gate(j) {
  close();
  const text = { auth: 'Открой квест через бота в Telegram.', early: 'Экспресс ещё не прибыл. Старт ' + new Date(j.start).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + '.', ended: 'Путешествие завершено. До встречи!' }[j.error] || 'Что-то пошло не так. Открой квест заново.';
  app.className = ''; app.replaceChildren(el('p', { class: 'center' }, text));
}

function close() { overlay.hidden = true; overlay.replaceChildren(); }
function sheet(title, content, action) {
  overlay.replaceChildren(el('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
    el('h2', {}, title), el('div', { class: 'body' }, ...content),
    action, el('button', { onclick: close }, 'Закрыть')));
  overlay.hidden = false;
}
const text = t => el('p', { style: 'white-space:pre-line' }, t);
const ICONS = {
  ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v2m0 2v2m0 2v2"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  postcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M14 8h4v4h-4zM6 10h5M6 13h5M6 16h9"/>',
  key: '<circle cx="8" cy="8" r="4.5"/><path d="M11.5 11.500L20 20m-4-4l2.500-2.500"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/>',
  bag: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M9 8V5h6v3M8 8v12m8-12v12"/>',
  book: '<path d="M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1zm0 0v13"/>',
  hint: '<path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3 11v2h6v-2a6 6 0 0 0-3-11z"/>'
};
const icon = name => { const s = el('span', { class: 'ico' }); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`; return s; };
const art = markup => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };
const inspect = (title, ic, body, action) => sheet(title, [el('div', { class: 'big' }, icon(ic)), text(body)], action);
const bag = () => sheet('Сумка', [state.items.length
  ? el('div', { class: 'grid' }, ...state.items.map(id => el('button', { onclick: () => inspect(ITEMS[id][1], ITEMS[id][0], ITEMS[id][2]) }, icon(ITEMS[id][0]), ITEMS[id][1])))
  : text('Пока пусто. Предметы появятся по пути.')]);
const journal = () => sheet('Дело № 0911', [
  ...state.journal.map((t, i) => el('div', { class: 'entry' }, el('b', {}, `Улика ${i + 1}`), t)),
  !state.journal.length && text('Улик пока нет. Первая ждёт на платформе.'),
  el('div', { class: 'entry secret' }, el('b', {}, `Тайные страницы: ${found.size} из 6`),
    found.size ? PAGES.map((p, i) => found.has(i) ? p.text : '▮▮▮▮▮').join(' ') : 'Кто-то оставил записки. Их видно только с фонариком.')
].filter(Boolean));
const nav = (hint, view) => el('nav', { class: 'nav' }, el('button', { onclick: bag }, 'Сумка'), el('button', { onclick: journal }, 'Дело'),
  view && el('button', { class: 'torch', 'aria-pressed': 'false', onclick: e => { const on = torch(view); e.currentTarget.setAttribute('aria-pressed', String(on)); if (on) toast('Води пальцем по кадру и ищи записку.'); } }, 'Фонарик'),
  hint && el('button', { onclick: () => sheet('Подсказка', [text(hint)]) }, 'Подсказка'));

// Всплывающая «пилюля» о новом предмете
let pillTimer;
function pill(id) {
  document.getElementById('pill')?.remove();
  const p = el('div', { id: 'pill', role: 'status' }, icon(ITEMS[id][0]), el('div', {}, el('small', {}, 'Улика приобщена к делу'), el('b', {}, ITEMS[id][1])));
  document.body.append(p);
  clearTimeout(pillTimer); pillTimer = setTimeout(() => p.remove(), 3200);
}

const W = 941, H = 1672;
let observer;
const preload = i => { if (SCENES[i]) new Image().src = SCENES[i].image; };

// Кадр заполняет область без искажений, зоны нажатия двигаются вместе с ним
function frame(sc) {
  const pic = el('div', { class: 'pic' }, el('img', { src: sc.image, alt: '' }));
  const view = el('div', { class: 'view' }, pic);
  observer?.disconnect();
  observer = new ResizeObserver(() => {
    const vw = view.clientWidth, vh = view.clientHeight, head = view.querySelector('header')?.offsetHeight || 0;
    const k = Math.max(vw / W, vh / H), mid = (sc.keep[0] + sc.keep[1]) / 2 * k;
    const top = Math.min(0, Math.max(vh - H * k, (head + vh) / 2 - mid));
    pic.style.cssText = `width:${W * k}px;height:${H * k}px;left:${(vw - W * k) / 2}px;top:${top}px`;
  });
  observer.observe(view);
  return { view, pic };
}
const place = ([x1, y1, x2, y2]) => `left:${x1 / W * 100}%;top:${y1 / H * 100}%;width:${(x2 - x1) / W * 100}%;height:${(y2 - y1) / H * 100}%`;
const ARROW = '<svg class="spray" viewBox="0 0 100 70" aria-hidden="true"><path d="M8 40q30-8 70-5M56 14q16 16 32 20-18 8-30 24"/><path d="M26 42v18M70 36v24" class="drip"/></svg>';

function startScreen() {
  observer?.disconnect();
  app.className = 'start';
  app.replaceChildren(
    el('img', { class: 'poster', src: START_IMAGE, alt: 'GWMS — The Last Christmas' }),
    chromeStar('hero'),
    el('div', { class: 'dock' },
      el('p', { class: 'file' }, el('b', {}, 'Дело № 0911'), el('span', {}, 'Одна посылка. Ни отправителя, ни следов. Найдёшь её до полуночи?')),
      el('button', { class: 'primary', onclick: async () => { if (await api('start')) { started = true; render(); } } }, state.started ? 'Продолжить расследование' : 'Открыть дело'),
      el('p', { class: 'mute' }, 'С 31 декабря по 5 января, 15–20 минут')));
  preload(state.stage);
}

// Вспышка и поздравление после открытия посылки
function celebrate() {
  const box = el('div', { id: 'celebrate', role: 'status' }, el('div', { class: 'flash' }),
    el('h1', {}, el('span', {}, 'GWMS'), 'HAPPY NEW YEAR'));
  document.body.append(box);
  tg?.HapticFeedback?.impactOccurred('heavy');
  setTimeout(render, 700);
  setTimeout(() => box.classList.add('out'), 3000);
  setTimeout(() => box.remove(), 3600);
}

async function send(type, value) {
  const j = await api('act', { type, value });
  if (!j) return;
  const r = j.result;
  tg?.HapticFeedback?.notificationOccurred(r.ok ? 'success' : 'error');
  if (r.ok && (r.item || state.stage === 6)) selected = null;
  if (type === 'parcel' && r.ok) return celebrate();
  render();
  if (r.item) pill(r.item);
  else if (r.message) { toast(r.message); if (!r.ok) { app.classList.remove('shake'); void app.offsetWidth; app.classList.add('shake'); } }
}

async function tap(spot) {
  if (state.stage === 0 && spot.id === 'board') { if (!state.flags.board) await send('board'); return inspect('Табло', spot.look.icon, spot.look.text); }
  if (state.stage === 2 && spot.id === 'arrow') return send('arrow');
  if (state.stage === 5 && spot.id === 'letter') { if (!state.flags.letter) await send('letter'); return inspect('Письмо', spot.look.icon, spot.look.text); }
  selected = spot.id; render();
  if (spot.look && spot.id !== 'parcel') inspect(spot.label, spot.look.icon, spot.look.text, el('button', { class: 'primary', onclick: close }, 'Выбрать'));
}

function mainAction() {
  const s = state.stage;
  if (s === 2) return send('bridge');
  if (s === 5) return send('parcel');
  if (!selected) return toast('Сначала выбери объект на сцене.');
  send(['train', 'suitcase', null, null, 'door'][s], selected);
}

// Свои цифровые кнопки: системная клавиатура открывается не везде и закрывает экран
function keypad() {
  let digits = '';
  const screen = el('output', { class: 'display', 'aria-live': 'polite' });
  const ok = el('button', { class: 'primary', onclick: async () => {
    await send('time', digits.slice(0, 2) + ':' + digits.slice(2));
    if (state.stage === 3) keypad();
  } }, 'Завести часы');
  const show = () => { const d = digits.padEnd(4, '–'); screen.textContent = d.slice(0, 2) + ':' + d.slice(2); ok.disabled = digits.length < 4; };
  const key = (label, press, name) => el('button', { 'aria-label': name || label, onclick: () => { press(); show(); tg?.HapticFeedback?.selectionChanged(); } }, label);
  const digit = n => key(String(n), () => { if (digits.length < 4) digits += n; });
  sheet('Который час?', [text('23:40 → 23:50 → 00:05 → ?'), screen,
    el('div', { class: 'keys' }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit), key('Сброс', () => digits = ''), digit(0), key('⌫', () => digits = digits.slice(0, -1), 'Стереть'))], ok);
  show();
}

function render() {
  close();
  if (!started) return startScreen();
  if (state.stage >= 6) return finale();
  app.className = '';
  const sc = SCENES[state.stage];
  const { view, pic } = frame(sc);
  preload(state.stage + 1);
  for (const sp of sc.spots) {
    if (sp.after && !state.flags[sp.after]) continue;
    const button = el('button', { class: `spot${selected === sp.id ? ' sel' : ''}${sp.above ? ' above' : ''}${sp.over ? ' clue' : ''}`, 'aria-label': sp.label, style: place(sp.box), onclick: () => tap(sp) }, el('span', {}, sp.short || sp.label));
    if (sp.over === 'arrow') button.insertAdjacentHTML('afterbegin', ARROW);
    pic.append(button);
  }
  view.append(el('header', {}, el('h2', {}, sc.title), el('span', {}, `Глава ${ROMAN[state.stage]}`),
    el('div', { class: 'route', 'aria-hidden': 'true' }, ...SCENES.map((_, i) => el('i', { class: i < state.stage ? 'done' : i === state.stage ? 'now' : '' }))),
    el('p', {}, sc.task)));
  let action = el('button', { class: 'primary', onclick: mainAction }, sc.button);
  let extra = sc.choices && el('div', { class: 'choices' }, ...sc.choices.map(c => el('button', { class: selected === c.id ? 'sel' : '', 'aria-pressed': String(selected === c.id), onclick: () => { selected = c.id; render(); } }, el('b', {}, c.sub), el('small', {}, c.label))));
  if (state.stage === 3) {
    view.append(el('p', { class: 'sequence' }, '23:40 → 23:50 → 00:05 → ?'));
    action = el('button', { class: 'primary', onclick: keypad }, 'Ввести время');
  }
  const page = PAGES[state.stage], n = state.stage;
  if (!found.has(n)) pic.append(el('button', { class: 'page', 'aria-label': 'Записка', style: `left:${page.at[0] / W * 100}%;top:${page.at[1] / H * 100}%`, onclick: e => {
    found.add(n); store.set('gwms-pages', [...found]); e.currentTarget.remove(); tg?.HapticFeedback?.notificationOccurred('success');
    sheet('Тайная страница', [el('p', { class: 'note' }, page.text), text(`Найдено ${found.size} из 6.`)]);
  } }, '✦'));
  app.replaceChildren(view, el('div', { class: 'dock' }, extra, action, nav(sc.hint, view)));
  if (!seen.has(n)) { seen.add(n); store.set('gwms-seen', [...seen]); chapter(n, sc.title, sc.image); }
}

function finale() {
  observer?.disconnect();
  app.className = 'finale';
  const open = async () => { const j = await api('reward'); if (!j) return; if (j.soldOut) return toast('Подарки закончились. Напиши организаторам.'); render(); };
  app.replaceChildren(
    el('img', { class: 'poster', src: SCENES[5].image, alt: '' }),
    chromeStar('big'),
    el('h2', {}, reward ? 'YOUR REWARD' : 'DELIVERY COMPLETE'),
    el('div', { class: 'center' }, ...(reward
      ? [el('div', { class: 'reward' }, reward.split('\n')[0], el('small', {}, reward.split('\n').slice(1).join(' '))), el('p', {}, 'Подарок закреплён за твоим профилем.')]
      : [el('h1', { class: 'wish' }, el('span', {}, 'GWMS'), el('span', {}, 'HAPPY'), el('span', {}, 'NEW YEAR')),
         el('p', { class: 'verdict' }, `Дело закрыто. Посылка не терялась: она искала получателя. Получатель: ${tg?.initDataUnsafe?.user?.first_name || 'ты'}.`),
         found.size === 6 && el('p', { class: 'note' }, PAGES.map(p => p.text).join(' '))].filter(Boolean))),
    el('div', { class: 'dock' }, !reward && el('button', { class: 'primary', onclick: open }, 'OPEN YOUR GIFT'), nav()));
}

api('state').then(j => j && render());
