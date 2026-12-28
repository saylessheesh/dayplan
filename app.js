'use strict';

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Builds an element. Text is always inserted as text, never as HTML.
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}

const ICONS = {
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10',
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6',
  day: 'M4 6h16M4 12h10M4 18h13', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  saved: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1-4 4-6 8-6s7 2 8 6',
  settings: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5v6M8 13v6',
  pin: 'M12 21c5-6 7-9 7-12a7 7 0 10-14 0c0 3 2 6 7 12zM12 11a2 2 0 100-4 2 2 0 000 4z'
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  s.append(p);
  return s;
}

/* ---------- dates and times ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = s => new Date(s + 'T12:00:00');
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const monday = s => addDays(s, -((toDate(s).getDay() + 6) % 7));
const fmt = (s, o) => toDate(s).toLocaleDateString('en-GB', o);
const mins = t => { const [a, b] = t.split(':'); return a * 60 + +b; };
const clock = m => { m = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function length(m) {
  if (!m.start || !m.end) return 0;
  const d = mins(m.end) - mins(m.start);
  return d < 0 ? d + 1440 : d;
}
function span(n) {
  const a = Math.floor(n / 60), b = n % 60;
  return [a && `${a} h`, b && `${b} min`].filter(Boolean).join(' ');
}

/* ---------- storage (IndexedDB, on this device only) ---------- */
let db;
const data = { modules: new Map(), items: new Map(), groups: new Map() };
const STORES = ['modules', 'items', 'groups'];
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

async function openDb() {
  const req = indexedDB.open('dayplan', 2);
  req.onupgradeneeded = e => {
    if (e.oldVersion < 1) {
      req.result.createObjectStore('modules', { keyPath: 'id' });
      req.result.createObjectStore('items', { keyPath: 'id' });
    }
    // Version 2 adds groups. Existing plans stay as they are.
    const groups = req.result.createObjectStore('groups', { keyPath: 'id' });
    ['Morning', 'Afternoon', 'Evening'].forEach((label, i) => groups.put({ id: 'g-' + label.toLowerCase(), label, tint: i, made: i }));
  };
  req.onblocked = () => toast('Close other Dayplan tabs to finish the update.');
  db = await done(req);
  db.onversionchange = () => db.close();
  for (const s of STORES)
    for (const r of await done(db.transaction(s).objectStore(s).getAll())) data[s].set(r.id, r);
}
function write(stores, fn) {
  return new Promise((ok, no) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error);
    fn(tx);
  });
}
async function put(store, rec) {
  await write([store], tx => tx.objectStore(store).put(rec));
  data[store].set(rec.id, rec);
  navigator.storage?.persist?.().catch(() => {});
}
async function remove(store, rec) {
  await write([store], tx => tx.objectStore(store).delete(rec.id));
  data[store].delete(rec.id);
  render();
  toast(`Deleted ${rec.title || rec.label}`, 'Undo', async () => { await put(store, rec); render(); });
}
const pref = {
  get(k) { try { return JSON.parse(localStorage.getItem('dayplan.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('dayplan.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------- toast ---------- */
let toastTimer;
function toast(text, action, fn) {
  const t = $('#toast');
  const hide = () => { try { t.hidePopover(); } catch { t.hidden = true; } };
  clearTimeout(toastTimer);
  hide();
  t.hidden = false;
  t.replaceChildren(h('span', {}, text), action ? h('button', { type: 'button', onclick: () => { hide(); fn(); } }, action) : '');
  try { t.showPopover(); } catch {}
  toastTimer = setTimeout(hide, action ? 7000 : 3500);
}

/* ---------- places ---------- */
const validPoint = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
const isLink = s => /^https?:\/\/\S+$/i.test(s || '');
const hasPin = l => !!l && validPoint(l.lat, l.lng);
const hasPlace = l => !!l && (hasPin(l) || !!l.label || !!l.url);
const placeName = l => l.label || (hasPin(l) ? `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}` : 'Google Maps link');

// Understands "52.52, 13.40" and full Google Maps links.
function parsePoint(text) {
  const s = (text || '').trim();
  let link = s;
  if (isLink(s)) { try { link = decodeURIComponent(s); } catch {} }
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const m = isLink(s)
    ? link.match(new RegExp(`!3d${N}!4d${N}`)) || link.match(new RegExp(`[?&](?:q|query|ll|destination)=${N},[\\s+]*${N}`)) || link.match(new RegExp(`@${N},${N}`))
    : s.match(new RegExp(`^\\(?${N}\\s*[,;\\s]\\s*${N}\\)?$`));
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  if (!validPoint(lat, lng)) return null;
  const name = isLink(s) && link.match(/\/place\/([^/@]+)/);
  const label = name ? name[1].replace(/\+/g, ' ') : '';
  return { lat, lng, label: parsePointOnly(label) ? '' : label };
}
const parsePointOnly = s => /^[\d\s.,°'"NSEW-]*$/.test(s);

function mapsUrl(l) {
  if (hasPin(l)) return `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;
  if (isLink(l.url)) return l.url;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.label)}`;
}

/* ---------- maps (Leaflet + OpenStreetMap) ---------- */
function makeMap(el, opts) {
  const map = L.map(el, { zoomControl: false, ...opts });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, crossOrigin: true,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);
  const watch = new ResizeObserver(() => map.invalidateSize());
  watch.observe(el);
  map.on('unload', () => watch.disconnect());
  return map;
}
const pinIcon = text => L.divIcon({
  className: '', iconSize: [36, 36], iconAnchor: [18, 40], popupAnchor: [0, -36],
  html: `<div class="pin" style="width:36px;height:36px;transform:rotate(-45deg)"><span style="transform:rotate(45deg)">${Number(text) || ''}</span></div>`
});

/* ---------- pictures ---------- */
const TINTS = [['#f7d9a0', '#4a2c00'], ['#c9e4df', '#073f3b'], ['#dccdf0', '#3a1d4e'], ['#f5cbd3', '#5c1226'], ['#cfdcf4', '#14305f'], ['#dbe6b8', '#33420a']];
const safePhoto = p => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);
function picture(item, cls = '.pic') {
  const label = item.label || '';
  if (safePhoto(item.photo)) return h('div' + cls, { style: { backgroundImage: `url(${item.photo})` } });
  const [bg, fg] = TINTS[[...label].reduce((a, c) => a + c.codePointAt(0), 0) % TINTS.length];
  return h('div' + cls, { 'aria-hidden': 'true', style: { background: bg, color: fg } }, ([...label][0] || '?').toUpperCase());
}
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight), out = Math.min(480, side);
    const c = document.createElement('canvas');
    c.width = c.height = out;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, out, out);
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- state ---------- */
let tab = 'day', date = today(), dayMap = null;
const KINDS = { person: 'Person', place: 'Place', activity: 'Activity' };
const GROUPS = { person: 'People', place: 'Places', activity: 'Activities' };
const byLabel = (a, b) => a.label.localeCompare(b.label);
const itemsOf = kind => [...data.items.values()].filter(i => i.kind === kind).sort(byLabel);
const groupList = () => [...data.groups.values()].sort((a, b) => a.made - b.made);
const groupOf = m => data.groups.get(m.group) || null;
const tint = g => TINTS[g.tint] || TINTS[0];
const attached = m => (m.items || []).map(id => data.items.get(id)).filter(Boolean);
const modulesOn = d => [...data.modules.values()].filter(m => m.date === d)
  .sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.end || '').localeCompare(b.end || ''));
const busyDays = () => new Set([...data.modules.values()].map(m => m.date));

/* ---------- rendering ---------- */
function render() {
  dayMap?.remove();
  dayMap = null;
  const top = $('#main').scrollTop;
  renderHead();
  renderTabs();
  $('#fab').hidden = tab !== 'day' && tab !== 'saved';
  $('#fab').setAttribute('aria-label', tab === 'saved' ? 'Add saved item' : 'Add module');
  const main = $('#main');
  main.replaceChildren(({ day: dayView, map: mapView, saved: savedView, settings: settingsView })[tab]());
  main.scrollTop = top;
  if (tab === 'map') startDayMap();
}
function go(d) { date = d; $('#main').scrollTop = 0; render(); }

function renderHead() {
  const head = $('#head');
  if (tab === 'saved' || tab === 'settings') {
    head.replaceChildren(h('div.top', {}, h('h1', {}, tab === 'saved' ? 'Saved' : 'Settings')));
    return;
  }
  const busy = busyDays(), start = monday(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  head.replaceChildren(
    h('div.top', {},
      h('button.date', { type: 'button', onclick: openMonth, 'aria-label': fmt(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '. Open calendar' },
        h('h1', {}, fmt(date, { weekday: 'long' })),
        h('span', {}, fmt(date, { day: 'numeric', month: 'long', year: 'numeric' }), icon('down'))),
      date !== today() && h('button.today', { type: 'button', onclick: () => go(today()) }, 'Today')),
    h('div.week', {},
      h('button', { type: 'button', 'aria-label': 'Previous week', onclick: () => go(addDays(date, -7)) }, icon('left')),
      days.map(d => h('button' + (d === date ? '.sel' : '') + (d === today() ? '.now' : '') + (busy.has(d) ? '.has' : ''), {
        type: 'button', onclick: () => go(d), 'aria-current': d === date ? 'date' : null,
        'aria-label': fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }) + (busy.has(d) ? ', has modules' : '')
      }, h('small', {}, fmt(d, { weekday: 'short' })), h('b', {}, String(toDate(d).getDate())), h('i'))),
      h('button', { type: 'button', 'aria-label': 'Next week', onclick: () => go(addDays(date, 7)) }, icon('right'))));
}

function renderTabs() {
  $('#tabs').replaceChildren(...[['day', 'Day'], ['map', 'Map'], ['saved', 'Saved'], ['settings', 'Settings']].map(([id, name]) =>
    h('button', { type: 'button', 'aria-current': tab === id ? 'page' : null, onclick: () => { tab = id; $('#main').scrollTop = 0; render(); } }, icon(id), name)));
}

function moduleCard(m, { live, overlap, len = 0 } = {}) {
  const items = attached(m);
  const lead = items.find(i => safePhoto(i.photo)) || items[0];
  return h('article.mod' + (live ? '.live' : ''), { 'data-len': len },
    h('button.open', { type: 'button', 'aria-label': `Open ${m.title}`, onclick: () => openDetail(m.id) }),
    lead && picture(lead),
    h('div.body', {},
      h('h3', {}, m.title),
      overlap && h('p.warn', {}, 'Overlaps with the module before'),
      m.notes && h('p', {}, m.notes),
      items.length > 1 && h('div.minis', {}, items.map(i => h('span', {}, picture(i, '.av'), i.label))),
      hasPlace(m.loc) && placeLink(m.loc)));
}
const placeLink = l => h('a.loc', { href: mapsUrl(l), target: '_blank', rel: 'noopener', 'aria-label': `Open ${placeName(l)} in Google Maps` },
  icon('pin'), h('span', {}, placeName(l)));

function dayView() {
  const all = modulesOn(date), view = h('div.view.day');
  if (!all.length) {
    view.append(h('div.empty', {},
      h('h2', {}, 'Nothing planned yet'),
      h('p', {}, data.items.size ? 'Add a module, or start from someone or something you saved.' : 'Add a module for a meeting, an errand or a block of focus time. Save people, places and activities you reuse under Saved.'),
      h('button.btn.main', { type: 'button', onclick: () => editModule() }, 'Add module')));
    return view;
  }
  view.append(sizeBar(view));
  const loose = all.filter(m => !m.start), timed = all.filter(m => m.start);
  const timedGroups = new Set(timed.map(groupOf).filter(Boolean));
  // Any-time modules join their group's section. Without a timed section they are listed first.
  const early = loose.filter(m => !timedGroups.has(groupOf(m)));
  if (early.length) {
    view.append(h('h2.sub', {}, 'Any time'), ...early.filter(m => !groupOf(m)).map(m => moduleCard(m)));
    for (const g of groupList()) {
      const mine = early.filter(m => groupOf(m) === g);
      if (mine.length) {
        const sec = groupSection(g);
        sec.body.append(...mine.map(m => moduleCard(m)));
        sec.finish(mine.length);
        view.append(sec.el);
      }
    }
    if (timed.length) view.append(h('h2.sub', {}, 'Schedule'));
  }
  const now = date === today() ? nowMins() : -1, seenGroups = new Set();
  let nowShown = now < 0, cursor = null, run = null;
  const nowLine = () => { nowShown = true; return h('div.nowline', { 'aria-label': `Now, ${clock(now)}` }, clock(now)); };
  const endRun = () => { run?.sec.finish(run.count, run.from, run.to, now); run = null; };
  for (const m of timed) {
    const s = mins(m.start), len = length(m), e = s + len, g = groupOf(m);
    if (run && run.g !== g) endRun();
    let box = run ? run.sec.body : view;
    if (cursor != null && s - cursor >= 15) {
      const from = cursor, free = s - cursor, group = run ? g.id : '';
      if (!nowShown && now < from) box.append(nowLine());
      box.append(h('div.line', {}, h('span'), h('button.gap', {
        type: 'button', 'data-len': free, 'aria-label': `Add a module at ${clock(from)}, ${span(free)} free`,
        onclick: () => editModule({ start: clock(from), end: clock(from + Math.min(60, free)), group })
      }, `${span(free)} free`, icon('plus'))));
    }
    if (!nowShown && now < s) box.append(nowLine());
    if (g && !run) {
      run = { g, sec: groupSection(g, seenGroups.has(g)), count: 0, from: s, to: e };
      view.append(run.sec.el);
      box = run.sec.body;
      if (!seenGroups.has(g)) {
        const mine = loose.filter(x => groupOf(x) === g);
        box.append(...mine.map(x => h('div.line', {}, h('div.at', {}, h('small.solo', {}, 'Any time')), moduleCard(x))));
        run.count += mine.length;
      }
      seenGroups.add(g);
    }
    if (run) { run.count++; run.to = Math.max(run.to, e); }
    const live = now >= s && now < e;
    if (live) nowShown = true;
    box.append(h('div.line', {},
      h('div.at', {}, m.start, m.end && h('small', {}, m.end + (e >= 1440 && m.end < m.start ? ' +1' : ''))),
      moduleCard(m, { live, overlap: cursor != null && s < cursor, len })));
    cursor = Math.max(cursor ?? 0, e);
  }
  endRun();
  if (!nowShown && timed.length) view.append(nowLine());
  view.append(h('button.btn.wide', { type: 'button', onclick: () => groupDay() }, 'Group modules'));
  view.querySelectorAll('[data-len]').forEach(el => el.style.setProperty('--len', el.dataset.len));
  return view;
}

// Sets how tall modules and groups are drawn. The choice is remembered on this phone.
const SIZES = ['Titles only', 'Small', 'Medium', 'Normal', 'Large'];
let size = pref.get('size');
if (!SIZES[size]) size = 3;
function sizeBar(view) {
  const range = h('input', { type: 'range', min: 0, max: SIZES.length - 1, step: 1, value: size, 'aria-label': 'Module size', oninput: () => set(+range.value) });
  const less = h('button', { type: 'button', 'aria-label': 'Smaller modules', onclick: () => set(size - 1) }, icon('minus'));
  const more = h('button', { type: 'button', 'aria-label': 'Larger modules', onclick: () => set(size + 1) }, icon('plus'));
  const set = n => {
    size = Math.max(0, Math.min(SIZES.length - 1, n));
    pref.set('size', size);
    view.dataset.size = size;
    range.value = size;
    range.setAttribute('aria-valuetext', SIZES[size]);
    less.disabled = size === 0;
    more.disabled = size === SIZES.length - 1;
  };
  set(size);
  return h('div.size', {}, less, range, more);
}

// One group's section in the day: a header that folds, and the modules below it.
const folded = new Set();
function groupSection(g, again) {
  const key = date + g.id, [bg, fg] = tint(g);
  const body = h('div.gbody', { hidden: folded.has(key) }), info = h('small');
  const toggle = h('button.fold', { type: 'button', 'aria-expanded': String(!folded.has(key)), onclick: () => {
    folded.has(key) ? folded.delete(key) : folded.add(key);
    render();
  } }, icon('down'), h('span', {}, h('b', {}, g.label + (again ? ', continued' : '')), info));
  const el = h('section.group', { 'aria-label': g.label, style: { borderColor: bg } },
    h('div.ghead', { style: { background: bg, color: fg } }, toggle,
      h('button.gadd', { type: 'button', 'aria-label': `Add module to ${g.label}`, onclick: () => editModule({ group: g.id }) }, icon('plus')),
      h('button.gedit', { type: 'button', 'aria-label': `Edit group ${g.label}`, onclick: () => editGroup(g, null, date) }, 'Edit')), body);
  return {
    el, body,
    finish(count, from, to, now) {
      const n = `${count} ${count === 1 ? 'module' : 'modules'}`;
      info.textContent = from == null ? n : `${clock(from)}${to > from ? '–' + clock(to) : ''}, ${n}`;
      if (from != null && now >= from && now < to) el.classList.add('live');
    }
  };
}

function mapView() {
  const pins = modulesOn(date).filter(m => hasPin(m.loc));
  return h('div.full', {}, h('div', { id: 'daymap', style: { height: '100%' } }),
    !navigator.onLine ? h('p.over', {}, 'You’re offline. The map shows areas you’ve viewed before.')
      : !pins.length && h('p.over', {}, 'No pinned places on this day. Add coordinates to a module to see it here.'));
}
function startDayMap() {
  const pins = modulesOn(date).filter(m => hasPin(m.loc));
  dayMap = makeMap($('#daymap'));
  L.control.zoom({ position: 'topright' }).addTo(dayMap);
  pins.forEach((m, i) => L.marker([m.loc.lat, m.loc.lng], { icon: pinIcon(i + 1), title: m.title, alt: m.title }).addTo(dayMap)
    .bindPopup(h('div', {}, h('b', {}, m.title), h('br'), m.start ? `${m.start}${m.end ? '–' + m.end : ''}` : 'Any time', h('br'),
      h('a.pl', { href: mapsUrl(m.loc), target: '_blank', rel: 'noopener' }, 'Open in Google Maps'))));
  if (pins.length) dayMap.fitBounds(pins.map(m => [m.loc.lat, m.loc.lng]), { padding: [60, 60], maxZoom: 15 });
  else { const v = pref.get('view'); dayMap.setView(v ? v.c : [50, 10], v ? v.z : 4); }
}

function savedView() {
  const view = h('div.view');
  const groups = [h('h2.sub', {}, 'Groups'), h('div.chips', {},
    groupList().map(g => h('button.chip', { type: 'button', style: { background: tint(g)[0], color: tint(g)[1], borderColor: tint(g)[0] }, onclick: () => editGroup(g) }, g.label)),
    h('button.chip.new', { type: 'button', onclick: () => editGroup() }, icon('plus'), 'New group'))];
  if (!data.items.size) {
    view.append(h('div.empty', {}, h('h2', {}, 'Save what you reuse'),
      h('p', {}, 'Store people, places and activities once, with a picture. Then add them to any module with one tap.'),
      h('button.btn.main', { type: 'button', onclick: () => editItem() }, 'Add saved item')), ...groups);
    return view;
  }
  for (const k in GROUPS) {
    const list = itemsOf(k);
    if (list.length) view.append(h('h2.sub', {}, GROUPS[k]), h('div.grid', {}, list.map(i =>
      h('button.item', { type: 'button', onclick: () => editItem(i) }, picture(i), h('span', {}, i.label)))));
  }
  view.append(...groups);
  return view;
}

let installEvent = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function settingsView() {
  const last = pref.get('backup');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; } });
  return h('div.view', {},
    !standalone() && h('section.setting', {}, h('h2', {}, 'Install on this phone'),
      h('p', {}, installEvent ? 'Adds Dayplan to your home screen so it opens like any app.' : 'Android: open the browser menu and tap “Install app” or “Add to Home screen”. iPhone: in Safari, tap Share, then “Add to Home Screen”.'),
      installEvent && h('button.btn.main', { type: 'button', onclick: async () => { const e = installEvent; installEvent = null; await e.prompt(); render(); } }, 'Install')),
    h('section.setting', {}, h('h2', {}, 'Backup'),
      h('p', {}, `Your plans live only on this device. Save a backup file now and then, and use it to move to a new phone. ${last ? 'Last backup: ' + fmt(last, { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : 'No backup saved yet.'}`),
      h('div.row', {}, h('button.btn.main', { type: 'button', onclick: backup }, 'Save backup'),
        h('button.btn', { type: 'button', onclick: () => file.click() }, 'Restore backup'), file)),
    h('section.setting', {}, h('h2', {}, 'On this device'),
      h('p', {}, `${data.modules.size} modules and ${data.items.size} saved items.`)));
}

/* ---------- backup ---------- */
async function backup() {
  const out = { app: 'dayplan', version: 2, saved: new Date().toISOString(), modules: [...data.modules.values()], items: [...data.items.values()], groups: groupList() };
  const name = `dayplan-backup-${today()}.json`;
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  pref.set('backup', today());
  render();
  toast('Backup saved to your downloads');
}
const str = (v, n = 20000) => typeof v === 'string' ? v.slice(0, n) : '';
const time = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
function cleanLoc(l) {
  if (!l || typeof l !== 'object') return null;
  const out = { label: str(l.label, 500) };
  if (typeof l.lat === 'number' && typeof l.lng === 'number' && validPoint(l.lat, l.lng)) { out.lat = l.lat; out.lng = l.lng; }
  if (isLink(l.url)) out.url = l.url;
  return hasPlace(out) ? out : null;
}
async function restore(file) {
  let mods, items, groups;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'dayplan' || !Array.isArray(j.modules) || !Array.isArray(j.items)) throw 0;
    mods = j.modules.filter(m => m && str(m.id) && /^\d{4}-\d\d-\d\d$/.test(m.date) && !isNaN(toDate(m.date))).map(m => ({
      id: m.id, date: m.date, title: str(m.title, 300) || 'Untitled', start: time(m.start), end: time(m.end), notes: str(m.notes), group: str(m.group, 100),
      items: Array.isArray(m.items) ? m.items.filter(x => typeof x === 'string') : [], loc: cleanLoc(m.loc) }));
    items = j.items.filter(i => i && str(i.id) && Object.hasOwn(KINDS, i.kind)).map(i => ({
      id: i.id, kind: i.kind, label: str(i.label, 300) || 'Untitled', photo: safePhoto(i.photo) ? i.photo : '', mins: Number(i.mins) || 0, loc: cleanLoc(i.loc) }));
    groups = (Array.isArray(j.groups) ? j.groups : []).filter(g => g && str(g.id)).map(g => ({
      id: g.id, label: str(g.label, 300) || 'Untitled', tint: TINTS[g.tint] ? Number(g.tint) : 0, made: Number(g.made) || 0 }));
  } catch { return toast('That file isn’t a Dayplan backup. Choose a dayplan-backup .json file.'); }
  if (data.modules.size + data.items.size && !confirm(`Add ${mods.length} modules and ${items.length} saved items from this backup? Entries that exist in both are replaced by the backup version.`)) return;
  try {
    await write(STORES, tx => {
      mods.forEach(m => tx.objectStore('modules').put(m));
      items.forEach(i => tx.objectStore('items').put(i));
      groups.forEach(g => tx.objectStore('groups').put(g));
    });
  } catch { return toast('Couldn’t restore. Your phone may be out of storage.'); }
  mods.forEach(m => data.modules.set(m.id, m));
  items.forEach(i => data.items.set(i.id, i));
  groups.forEach(g => data.groups.set(g.id, g));
  render();
  toast('Backup restored');
}

/* ---------- dialogs ---------- */
function dialog(cls, label, onclose) {
  const d = h('dialog' + cls, { 'aria-label': label });
  d.addEventListener('close', () => { onclose?.(); d.remove(); });
  d.addEventListener('click', e => { if (e.target === d && d.classList.contains('sheet')) d.close(); });
  document.body.append(d);
  return d;
}
const closeBtn = fn => h('button.x', { type: 'button', 'aria-label': 'Close', onclick: fn }, icon('x'));

function openMonth() {
  const d = dialog('.sheet', 'Calendar');
  let first = date.slice(0, 7) + '-01';
  const shift = n => { const x = toDate(first); x.setMonth(x.getMonth() + n); first = iso(x); draw(); };
  const draw = () => {
    const busy = busyDays(), start = monday(first), cells = [];
    for (let c = start, i = 0; i % 7 || c.slice(0, 7) <= first.slice(0, 7); c = addDays(c, 1), i++) {
      const day = c;
      cells.push(c.slice(0, 7) !== first.slice(0, 7) ? h('span') : h('button' + (c === date ? '.sel' : '') + (c === today() ? '.now' : '') + (busy.has(c) ? '.has' : ''), {
        type: 'button', 'aria-label': fmt(c, { day: 'numeric', month: 'long' }) + (busy.has(c) ? ', has modules' : ''), onclick: () => { d.close(); go(day); }
      }, String(+c.slice(8)), h('i')));
    }
    d.replaceChildren(
      h('div.bar', {}, h('h2', {}, fmt(first, { month: 'long', year: 'numeric' })),
        h('button.x', { type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left')),
        h('button.x', { type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right')),
        closeBtn(() => d.close())),
      h('div.month', {}, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => h('small', {}, x)), cells));
  };
  draw();
  d.showModal();
}

function openDetail(id) {
  const m = data.modules.get(id);
  if (!m) return;
  let map;
  const d = dialog('.sheet', m.title, () => map?.remove());
  const items = attached(m), len = length(m);
  const mini = hasPin(m.loc) && h('div.mini');
  d.append(
    h('div.bar', {}, h('h2', {}, m.title), closeBtn(() => d.close())),
    h('div.scroll', {},
      h('p.when', {}, fmt(m.date, { weekday: 'long', day: 'numeric', month: 'long' }), h('br'),
        m.start ? `${m.start}${m.end ? '–' + m.end : ''}${len ? ` (${span(len)})` : ''}` : 'Any time',
        groupOf(m) && [h('br'), `Group: ${groupOf(m).label}`]),
      m.notes && h('p.notes', {}, m.notes),
      items.length > 0 && h('div.people', {}, items.map(i => h('div', {}, picture(i), i.label))),
      mini,
      hasPlace(m.loc) && h('p', { style: { margin: mini ? '0 0 10px' : '16px 0 10px', overflowWrap: 'anywhere' } }, placeName(m.loc)),
      hasPlace(m.loc) && h('a.btn.go', { href: mapsUrl(m.loc), target: '_blank', rel: 'noopener', style: { width: '100%' } }, icon('pin'), 'Open in Google Maps'),
      h('div.row.acts', {},
        h('button.btn.main', { type: 'button', onclick: () => { d.close(); editModule(m); } }, 'Edit'),
        h('button.btn', { type: 'button', onclick: () => { d.close(); editModule({ ...m, id: null }); } }, 'Duplicate'),
        h('button.btn.bad', { type: 'button', onclick: () => { d.close(); remove('modules', m).catch(saveFailed); } }, 'Delete'))));
  d.showModal();
  if (mini) {
    map = makeMap(mini, { dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false, keyboard: false });
    map.setView([m.loc.lat, m.loc.lng], 15);
    L.marker([m.loc.lat, m.loc.lng], { icon: pinIcon(''), interactive: false, keyboard: false }).addTo(map);
  }
}
const saveFailed = () => toast('Couldn’t save. Your phone may be out of storage.');

// Shared frame for the two forms: header, scroll area, save button, discard check.
function formDialog(title, fields, read, save) {
  const d = dialog('', title);
  const err = h('p.err', { role: 'alert', hidden: true });
  const start = JSON.stringify(read());
  const leave = () => JSON.stringify(read()) === start || confirm('Discard your changes?');
  let busy = false;
  d.addEventListener('cancel', e => { if (e.target === d && !leave()) e.preventDefault(); });
  d.append(h('form', {
    novalidate: true, onsubmit: async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        const problem = await save(read());
        if (problem) { err.textContent = problem; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); }
        else d.close();
      } catch { err.textContent = 'Couldn’t save. Your phone may be out of storage.'; err.hidden = false; }
      busy = false;
    }
  },
    h('div.bar', {}, h('h2', {}, title), closeBtn(() => { if (leave()) d.close(); })),
    h('div.scroll', {}, fields, err),
    h('div.foot', {}, h('button.btn.main', { type: 'submit' }, 'Save'))));
  d.showModal();
  d.querySelector('.x').blur();
  return d;
}

/* ---------- location field ---------- */
function locationField(initial) {
  let url = initial?.url || '';
  const name = h('input', { type: 'text', placeholder: 'Name, address or Google Maps link', autocomplete: 'off', value: initial?.label || (hasPin(initial) ? '' : url) });
  const pt = h('input', { type: 'text', autocomplete: 'off', value: hasPin(initial) ? `${initial.lat}, ${initial.lng}` : '' });
  const found = h('div.found', { hidden: true });
  const msg = h('small', { role: 'status', hidden: true });
  const say = t => { msg.textContent = t; msg.hidden = !t; };
  const setPoint = (lat, lng) => { pt.value = `${+(+lat).toFixed(6)}, ${+(+lng).toFixed(6)}`; };
  const takeLink = el => {
    const s = el.value.trim();
    if (!isLink(s)) return;
    const p = parsePoint(s);
    url = s;
    if (p) { url = ''; setPoint(p.lat, p.lng); if (el === name || (!name.value && p.label)) name.value = p.label; say(''); }
    else { if (el === pt) { pt.value = ''; if (!name.value) name.value = s; } say('Link saved. It opens in Google Maps, but it has no coordinates to show on the map here. Use “Pick on map” to add them.'); }
  };
  name.addEventListener('input', () => { takeLink(name); found.hidden = true; });
  pt.addEventListener('input', () => takeLink(pt));

  const search = async () => {
    const q = name.value.trim();
    if (!q || isLink(q)) return say('Type a name or address first.');
    if (!navigator.onLine) return say('Searching needs an internet connection. You can still enter coordinates.');
    say('Searching…');
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=' + encodeURIComponent(q));
      if (!r.ok) throw 0;
      const list = await r.json();
      say(list.length ? '' : 'Nothing found. Try adding the city, or pick the spot on the map.');
      found.hidden = !list.length;
      found.replaceChildren(...list.map(p => h('button', { type: 'button', onclick: () => { setPoint(p.lat, p.lon); found.hidden = true; say('Coordinates added.'); } }, p.display_name)));
    } catch { say('Search didn’t respond. Try again, or pick the spot on the map.'); }
  };
  const el = h('div.f', { role: 'group', 'aria-label': 'Location' },
    h('label', {}, h('b.lab', {}, 'Location'), name),
    h('div.row', { style: { marginTop: '8px' } },
      h('button.btn', { type: 'button', onclick: search }, 'Find address'),
      h('button.btn', { type: 'button', onclick: () => pickOnMap(parsePoint(pt.value), (a, b) => { setPoint(a, b); say(''); }) }, 'Pick on map')),
    found, msg,
    h('label', { style: { display: 'block', marginTop: '12px' } }, h('b.lab', {}, 'Coordinates'), pt, h('small', {}, 'Latitude, longitude')));
  return {
    el,
    empty: () => !name.value.trim() && !pt.value.trim(),
    set(l) { url = l.url || ''; name.value = l.label || (hasPin(l) ? '' : url); if (hasPin(l)) setPoint(l.lat, l.lng); else pt.value = ''; },
    bad: () => pt.value.trim() && !parsePoint(pt.value) ? 'Write the coordinates as latitude, longitude, for example 52.5200, 13.4050.' : '',
    read() {
      const label = name.value.trim(), p = parsePoint(pt.value), out = { label: isLink(label) ? '' : label };
      if (p) { out.lat = p.lat; out.lng = p.lng; }
      if (isLink(label)) out.url = label;
      else if (url && label) out.url = url;
      return hasPlace(out) ? out : null;
    }
  };
}

function pickOnMap(point, use) {
  let map;
  const d = dialog('', 'Pick on map', () => { const c = map.getCenter(); pref.set('view', { c: [c.lat, c.lng], z: map.getZoom() }); map.remove(); });
  const box = h('div', { style: { height: '100%' } });
  const note = h('p.over', { role: 'status' }, navigator.onLine ? 'Move the map until the pin sits on the spot.' : 'You’re offline. The map shows areas you’ve viewed before.');
  d.append(
    h('div.bar', {}, h('h2', {}, 'Pick on map'), closeBtn(() => d.close())),
    h('div.picker', {}, box, note, h('div.cross', {}, icon('pin'))),
    h('div.foot', {},
      h('button.btn', { type: 'button', onclick: () => {
        if (!navigator.geolocation) { note.textContent = 'This browser can’t share your location.'; return; }
        note.textContent = 'Finding you…';
        navigator.geolocation.getCurrentPosition(
          p => { if (d.open) { map.setView([p.coords.latitude, p.coords.longitude], 17); note.textContent = 'Move the map until the pin sits on the spot.'; } },
          () => { note.textContent = 'Location is unavailable. Check that this app is allowed to use it in your phone’s settings.'; },
          { enableHighAccuracy: true, timeout: 15000 });
      } }, 'My location'),
      h('button.btn.main', { type: 'button', onclick: () => { const c = map.getCenter().wrap(); use(c.lat, c.lng); d.close(); } }, 'Use this spot')));
  d.showModal();
  map = makeMap(box);
  L.control.zoom({ position: 'topright' }).addTo(map);
  const v = pref.get('view');
  if (point) map.setView([point.lat, point.lng], 16);
  else map.setView(v ? v.c : [50, 10], v ? v.z : 4);
  map.on('click', e => map.panTo(e.latlng));
}

/* ---------- module form ---------- */
const join = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1);
function suggestTitle(ids) {
  const items = ids.map(i => data.items.get(i)).filter(Boolean), of = k => items.filter(i => i.kind === k).map(i => i.label);
  const act = of('activity'), who = of('person'), where = of('place');
  if (act.length || who.length) return (join(act) || 'Meeting') + (who.length ? ' with ' + join(who) : '');
  return join(where);
}

function editModule(src = {}) {
  const isNew = !src.id;
  const base = { date, title: '', notes: '', items: [], loc: null, group: '', start: '', end: '', ...src };
  let chosen = base.items.filter(i => data.items.has(i)), autoTitle = !base.title, lastStart = base.start, usual = 0;
  const title = h('input', { type: 'text', value: base.title, autocomplete: 'off', maxlength: 200, oninput: () => { autoTitle = !title.value; } });
  const day = h('input', { type: 'date', value: base.date });
  const start = h('input', { type: 'time', value: base.start }), end = h('input', { type: 'time', value: base.end });
  const notes = h('textarea', { value: base.notes });
  const loc = locationField(base.loc);
  const group = groupPicker(data.groups.has(base.group) ? base.group : '', true);
  // Moving the start keeps the length.
  start.addEventListener('change', () => {
    if (start.value && end.value && lastStart) end.value = clock(mins(end.value) + mins(start.value) - mins(lastStart));
    else if (start.value && !end.value && usual) end.value = clock(mins(start.value) + usual);
    lastStart = start.value;
  });
  const picks = h('div.picks');
  const choose = i => {
    const on = chosen.includes(i.id);
    chosen = on ? chosen.filter(x => x !== i.id) : [...chosen, i.id];
    if (autoTitle) title.value = suggestTitle(chosen);
    if (!on) {
      if (hasPlace(i.loc) && loc.empty()) loc.set(i.loc);
      if (i.mins) usual = i.mins;
      if (i.mins && start.value) end.value = clock(mins(start.value) + i.mins);
    }
  };
  const drawPicks = () => picks.replaceChildren(
    ...Object.keys(KINDS).flatMap(itemsOf).map(i => {
      const b = h('button.pick', { type: 'button', 'aria-pressed': String(chosen.includes(i.id)), onclick: () => { choose(i); b.setAttribute('aria-pressed', String(chosen.includes(i.id))); } }, picture(i), h('span', {}, i.label));
      b.firstChild.append(h('i.tick', {}, icon('check')));
      return b;
    }),
    h('button.pick', { type: 'button', onclick: () => editItem(null, i => { choose(i); drawPicks(); }) }, h('div.pic.add', {}, icon('plus')), h('span', {}, 'New')));
  drawPicks();
  const read = () => ({ title: title.value.trim(), date: day.value, start: start.value, end: end.value, notes: notes.value.trim(), items: chosen, group: group.value(), loc: loc.read(), raw: loc.bad() });
  formDialog(isNew ? 'New module' : 'Edit module', [
    h('b.lab', {}, 'Add from saved'), picks,
    h('label.f', {}, h('b', {}, 'Name'), title),
    h('label.f', {}, h('b', {}, 'Date'), day),
    h('div.two', {}, h('label.f', {}, h('b', {}, 'Start'), start), h('label.f', {}, h('b', {}, 'End'), end)),
    h('small.hint', {}, 'Leave the times empty for something you can do any time that day.'),
    h('div.f', {}, h('b', {}, 'Group'), group.el),
    h('label.f', {}, h('b', {}, 'Notes'), notes),
    loc.el
  ], read, async v => {
    if (!v.title) return 'Give the module a name.';
    if (!v.date) return 'Choose a date.';
    if (v.end && !v.start) return 'Add a start time, or clear the end time.';
    if (v.raw) return v.raw;
    delete v.raw;
    await put('modules', { id: src.id || uid(), ...v });
    date = v.date;
    folded.delete(date + v.group);
    if (tab !== 'map') tab = 'day';
    render();
  });
}

/* ---------- groups ---------- */
function groupPicker(value, none, onpick) {
  const el = h('div.chips', { role: 'group', 'aria-label': 'Group' });
  const pick = id => { value = id; draw(); onpick?.(id); };
  const chip = (id, label, g) => h('button.chip', { type: 'button', 'aria-pressed': String(value === id), onclick: () => pick(id),
    style: g && { background: tint(g)[0], color: tint(g)[1], borderColor: tint(g)[0] } }, value === id && icon('check'), label);
  const draw = () => el.replaceChildren(...[none && chip('', 'No group'), ...groupList().map(g => chip(g.id, g.label, g)),
    h('button.chip.new', { type: 'button', onclick: () => editGroup(null, g => pick(g.id)) }, icon('plus'), 'New group')].filter(Boolean));
  draw();
  return { el, value: () => value };
}

// Tick list of one day's modules. Ticked modules belong to the group.
function memberList(day, groupId) {
  const el = h('div.members'), mods = modulesOn(day);
  let on = new Set();
  const load = id => {
    on = new Set(mods.filter(m => id && m.group === id).map(m => m.id));
    el.replaceChildren(...mods.map(m => {
      const other = groupOf(m);
      return h('label', {}, h('input', { type: 'checkbox', checked: on.has(m.id), onchange: e => { e.target.checked ? on.add(m.id) : on.delete(m.id); } }),
        h('span', {}, h('b', {}, m.title), h('small', {}, (m.start || 'Any time') + (other && other.id !== id ? `, now in ${other.label}` : ''))));
    }));
  };
  load(groupId);
  return {
    el, load, value: () => [...on].sort(),
    // Returns the modules that change when this list is saved for the group.
    changes: id => mods.filter(m => on.has(m.id) !== (m.group === id)).map(m => ({ ...m, group: on.has(m.id) ? id : '' }))
  };
}
async function saveGroup(group, mods) {
  await write(['groups', 'modules'], tx => {
    if (group) tx.objectStore('groups').put(group);
    mods.forEach(m => tx.objectStore('modules').put(m));
  });
  if (group) data.groups.set(group.id, group);
  mods.forEach(m => data.modules.set(m.id, m));
  render();
}

function groupDay() {
  const list = memberList(date, '');
  const pick = groupPicker('', false, id => list.load(id));
  formDialog('Group modules', [
    h('b.lab', {}, 'Group'), pick.el,
    h('div.f', {}, h('b', {}, 'Modules on ' + fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })), list.el)
  ], () => ({ group: pick.value(), mods: list.value() }), async v => {
    if (!v.group) return 'Choose a group, or create a new one.';
    await saveGroup(null, list.changes(v.group));
  });
}

function editGroup(src, onsaved, day) {
  let color = src ? src.tint : data.groups.size % TINTS.length;
  const label = h('input', { type: 'text', value: src?.label || '', autocomplete: 'off', maxlength: 100 });
  const list = day && memberList(day, src.id);
  const d = formDialog(src ? 'Edit group' : 'New group', [
    h('label.f', {}, h('b', {}, 'Group name'), label),
    h('div.f', { role: 'radiogroup', 'aria-label': 'Color' }, h('b', {}, 'Color'), h('div.dots', {}, TINTS.map(([bg, fg], i) =>
      h('label', {}, h('input', { type: 'radio', name: 'tint', checked: i === color, 'aria-label': ['Yellow', 'Mint', 'Lilac', 'Pink', 'Blue', 'Green'][i], onchange: () => { color = i; } }),
        h('span', { style: { background: bg, color: fg } }, icon('check')))))),
    list && h('div.f', {}, h('b', {}, 'Modules on ' + fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })), list.el),
    src && h('button.btn.bad.wide', { type: 'button', onclick: () => { d.close(); remove('groups', src).catch(saveFailed); } }, 'Delete group'),
    src && h('small.hint', {}, 'Deleting a group keeps its modules.')
  ], () => ({ label: label.value.trim(), color, mods: list ? list.value() : [] }), async v => {
    if (!v.label) return 'Give the group a name.';
    const rec = { id: src?.id || uid(), label: v.label, tint: v.color, made: src?.made ?? Date.now() };
    await saveGroup(rec, list ? list.changes(rec.id) : []);
    onsaved?.(rec);
  });
}

/* ---------- saved item form ---------- */
function editItem(src, onsaved) {
  const it = src || { kind: 'person', label: '', photo: '', mins: 0, loc: null };
  let photo = it.photo, kind = it.kind;
  const label = h('input', { type: 'text', value: it.label, autocomplete: 'off', maxlength: 200, oninput: () => drawPhoto() });
  const len = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1439, step: 5, value: it.mins || '' });
  const loc = locationField(it.loc);
  const shot = h('div.photo'), note = h('small.hint', { role: 'status' });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try { photo = await shrinkPhoto(f); note.textContent = ''; drawPhoto(); } catch { note.textContent = 'This picture can’t be opened. Try a JPEG or PNG.'; }
  } });
  const drawPhoto = () => shot.replaceChildren(picture({ label: label.value.trim(), photo }),
    h('div.row', {}, h('button.btn', { type: 'button', onclick: () => file.click() }, photo ? 'Change picture' : 'Add picture'),
      photo && h('button.btn', { type: 'button', onclick: () => { photo = ''; drawPhoto(); } }, 'Remove')));
  drawPhoto();
  const read = () => ({ kind, label: label.value.trim(), photo, mins: Math.max(0, Math.min(1439, Math.round(+len.value) || 0)), loc: loc.read(), raw: loc.bad() });
  const d = formDialog(src ? 'Edit saved item' : 'New saved item', [
    h('div.seg', { role: 'radiogroup', 'aria-label': 'Type' }, Object.entries(KINDS).map(([k, n]) =>
      h('label', {}, h('input', { type: 'radio', name: 'kind', value: k, checked: k === kind, onchange: () => { kind = k; } }), h('span', {}, n)))),
    h('label.f', {}, h('b', {}, 'Name'), label),
    h('div.f', {}, h('b', {}, 'Picture'), shot, note, file),
    h('label.f', {}, h('b', {}, 'Usual length in minutes'), len, h('small', {}, 'Optional. Sets the end time when you add this to a module.')),
    loc.el,
    h('small.hint', {}, 'Optional. Fills in the module’s location if it’s empty.'),
    src && h('button.btn.bad', { type: 'button', style: { width: '100%', marginTop: '24px' }, onclick: () => { d.close(); remove('items', src).catch(saveFailed); } }, 'Delete')
  ], read, async v => {
    if (!v.label) return 'Give it a name.';
    if (v.raw) return v.raw;
    delete v.raw;
    const rec = { id: src?.id || uid(), ...v };
    await put('items', rec);
    render();
    onsaved?.(rec);
  });
}

/* ---------- start ---------- */
$('#fab').append(icon('plus'));
$('#fab').addEventListener('click', () => tab === 'saved' ? editItem() : editModule());

let touch = null;
$('#main').addEventListener('touchstart', e => { touch = tab === 'day' && e.touches.length === 1 && !e.target.closest('.size') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
$('#main').addEventListener('touchend', e => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  touch = null;
  if (Math.abs(dx) > 80 && Math.abs(dy) < 50) go(addDays(date, dx < 0 ? 1 : -1));
}, { passive: true });

// Keep the "now" marker current, and move to the new day after midnight.
let seen = today();
function tick() {
  if (document.hidden || document.querySelector('dialog[open]')) return;
  if (today() !== seen) { if (date === seen) date = today(); seen = today(); render(); }
  else if (tab === 'day' && date === seen) render();
}
setInterval(tick, 60000);
document.addEventListener('visibilitychange', tick);
addEventListener('online', () => tab === 'map' && render());
addEventListener('offline', () => tab === 'map' && render());
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (tab === 'settings') render(); });
addEventListener('appinstalled', () => { installEvent = null; if (tab === 'settings') render(); });

openDb().then(render).catch(() => {
  $('#main').replaceChildren(h('div.view', {}, h('div.empty', {}, h('h2', {}, 'Storage is blocked'),
    h('p', {}, 'Dayplan keeps your plans in this browser’s storage. Leave private browsing or allow site data, then reload.'))));
});

if ('serviceWorker' in navigator) {
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => toast('A new version is ready', 'Update', () => { updating = true; w.postMessage('update'); });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  }).catch(() => {});
}
