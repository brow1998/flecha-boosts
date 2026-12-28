// Boost for myanimelist.net: what the styles can't do alone.

export {};

if (!document.body.classList.contains('ownlist')) {
  const font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&display=swap';
  document.head.append(font);

  // The site serves covers as small as 50x70. The same path without /r/WxH is the 225px original.
  const original = (url: string) => url.replace(/\/r\/\d+x\d+\//, '/').replace(/\?s=.*$/, '');
  for (const img of document.querySelectorAll<HTMLImageElement>('img[src*="/r/"], img[data-src*="/r/"]')) {
    const small = img.dataset.src || img.src;
    if (!/myanimelist\.net\/r\/\d+x\d+\/images\//.test(small)) continue;
    img.addEventListener('error', () => (img.src = small), { once: true });
    img.removeAttribute('srcset');
    delete img.dataset.srcset;
    if (img.dataset.src) img.dataset.src = original(small);
    if (img.src.includes('/r/')) img.src = original(img.src);
  }

  // Detail pages: a sharper cover, and its colours behind the title.
  const cover = document.querySelector<HTMLImageElement>('#content > table td.borderClass a > img[itemprop="image"], .leftside a > img');
  const src = cover?.dataset.src || cover?.src;
  if (cover && src && /\/images\/(anime|manga)\//.test(src)) {
    document.body.style.setProperty('--m-cover', `url("${src}")`);
    const large = new Image();
    large.onload = () => {
      cover.removeAttribute('srcset');
      delete cover.dataset.srcset;
      cover.dataset.src = large.src;
      cover.src = large.src;
    };
    large.src = src.replace(/(\d)(\.\w+)$/, '$1l$2');
  }
}

// ---- Hover card ----
// The site waits for the mouse to stop and only then asks the server for the text (0.3 to 1.5 s).
// Here the text of the covers on screen is already loaded, and the card opens right next to the cover.
if (!document.body.classList.contains('ownlist')) {
  const texts = new Map<string, Promise<string>>();
  const load = (card: HTMLElement) => {
    const [, kind, id] = card.getAttribute('rel')?.match(/^([am])(\d+)$/) ?? [];
    const url = `/${kind === 'm' ? 'manga' : 'anime'}/${id}/hover`;
    let text = texts.get(url);
    if (!text) {
      text = fetch(url).then((answer) => (id && answer.ok ? answer.text() : Promise.reject(answer.status)));
      texts.set(url, text);
      text.catch(() => texts.delete(url));
    }
    return text;
  };
  const cardOf = (trigger: Element) => document.querySelector<HTMLElement>(trigger.getAttribute('rel') || '#none');

  let wanted: HTMLElement | null = null;
  let shown: HTMLElement | null = null;
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    if (shown) shown.style.display = 'none';
    wanted = shown = null;
  };
  const show = async (card: HTMLElement, trigger: Element) => {
    const text = await load(card).catch(() => '');
    if (!text || wanted !== card) return;
    if (shown && shown !== card) shown.style.display = 'none';
    shown = card;
    card.className = 'hoverinfo';
    card.innerHTML = `<div class="hoverinfo-contaniner">${text}</div>`;
    card.style.display = 'block';
    const cover = (trigger.closest('.ranking-list')?.querySelector('a.hoverinfo_trigger') ?? trigger).getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const right = cover.right + 12;
    const left = cover.left - 12 - card.offsetWidth;
    const beside = right + card.offsetWidth + 8 <= width ? right : left >= 8 ? left : undefined;
    // In a narrow window neither side has room, so the card goes under the cover, or over it near the bottom.
    const under = cover.bottom + 8 + card.offsetHeight + 8 <= innerHeight ? cover.bottom + 8 : cover.top - 8 - card.offsetHeight;
    const top = beside === undefined ? under : Math.min(cover.top, innerHeight - card.offsetHeight - 8);
    card.style.left = `${Math.max(8, beside ?? Math.min(cover.left, width - card.offsetWidth - 8))}px`;
    card.style.top = `${Math.max(8, top)}px`;
  };

  // Capturing keeps the event from the site's own handler.
  document.addEventListener('mouseover', (e) => {
    const target = e.target as Element;
    const trigger = target.closest('a.hoverinfo_trigger');
    const card = trigger ? cardOf(trigger) : target.closest<HTMLElement>('.hoverinfo');
    if (trigger) e.stopPropagation();
    if (card && card === wanted) return clearTimeout(timer);
    if (!card || !trigger) {
      clearTimeout(timer);
      if (wanted) timer = window.setTimeout(hide, 120);
      return;
    }
    clearTimeout(timer);
    wanted = card;
    void load(card).catch(() => {});
    // Long enough not to flash while the mouse only crosses the covers.
    timer = window.setTimeout(() => show(card, trigger), 80);
  }, true);
  document.addEventListener('mouseleave', hide);
  addEventListener('scroll', hide, { passive: true });

  // One request at a time, and none after the site refuses one.
  const waiting = new Set<HTMLElement>();
  let busy = false;
  const preload = async () => {
    if (busy) return;
    busy = true;
    try {
      for (const card of waiting) {
        waiting.delete(card);
        await load(card);
      }
      busy = false;
    } catch (err) {
      console.warn('[boost] hover cards', err);
    }
  };
  const onScreen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const card = cardOf(target);
      if (card) isIntersecting ? waiting.add(card) : waiting.delete(card);
    }
    void preload();
  });
  document.querySelectorAll('.ranking-list > td > a.hoverinfo_trigger').forEach((trigger) => onScreen.observe(trigger));
}

// ---- "Want to watch" on Watchfolio ----
// This Watchfolio route knows which MAL pages are in the library, and saves titles. The key opens nothing else;
// instalar.py puts it in place from the file `chave`.
type Saved = { id: number; tipo: 'serie' | 'filme'; status: string };
const SERVICE = 'https://usewatchfolio.com/api/boost/myanimelist';
const KEY = '__CHAVE__';
const ask = (body: object) => fetch(SERVICE, { method: 'POST', credentials: 'omit', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body, (_, v) => (typeof v === 'string' ? v.slice(0, 200) : v)) });
// Titles found by name search, for pages the site's own table does not have yet.
const FOUND = 'wf-pares';
const found: Record<string, [string, number]> = (() => { try { return JSON.parse(localStorage.getItem(FOUND) ?? '{}'); } catch { return {}; } })();
const pt = navigator.language.startsWith('pt');
const say = pt
  ? { add: 'Adicionar ao Watchfolio', added: 'No Watchfolio', nao_achei: 'N\u00e3o achei este t\u00edtulo no Watchfolio', sem_permissao: 'O Watchfolio ainda n\u00e3o liberou esta a\u00e7\u00e3o para a sua conta', entrou: 'Entrou no quero ver', ja_estava: 'J\u00e1 estava no quero ver', saiu: 'Saiu do quero ver', nao_estava: 'N\u00e3o estava no quero ver', nao_mexi: 'N\u00e3o mexi: j\u00e1 est\u00e1 na sua biblioteca', falhou: 'O Watchfolio n\u00e3o respondeu. Tente de novo.' }
  : { add: 'Add to Watchfolio', added: 'On Watchfolio', nao_achei: 'This title wasn\u2019t found on Watchfolio', sem_permissao: 'Watchfolio hasn\u2019t allowed this for your account yet', entrou: 'Added to your list', ja_estava: 'It was already on your list', saiu: 'Removed from your list', nao_estava: 'It wasn\u2019t on your list', nao_mexi: 'Left as it is: already in your library', falhou: 'Watchfolio didn\u2019t answer. Try again.' };

function notice(text: string) {
  document.getElementById('wf-notice')?.remove();
  const box = Object.assign(document.createElement('div'), { id: 'wf-notice', textContent: text });
  box.setAttribute('role', 'status');
  document.body.append(box);
  setTimeout(() => box.remove(), 4000);
}

const statuses: Record<string, string> = pt
  ? { quero_ver: 'Quero ver', watching: 'Assistindo', up_to_date: 'Em dia', concluidas: 'Conclu\u00edda', vistos: 'Visto', paused: 'Pausada', stopped: 'Larguei' }
  : { quero_ver: 'Want to watch', watching: 'Watching', up_to_date: 'Up to date', concluidas: 'Finished', vistos: 'Watched', paused: 'Paused', stopped: 'Dropped' };

let library: Record<string, Saved> = {};
const painters: (() => void)[] = [];
const names: Record<string, () => (string | undefined)[]> = {};
let ready = false;
async function loadLibrary() {
  try {
    const pages = Object.fromEntries(Object.entries(names).map(([mal, of]) => [mal, of()]));
    const pares = Object.fromEntries(Object.entries(found).filter(([mal]) => mal in pages));
    const answer = await ask({ acao: 'biblioteca', paginas: pages, pares });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    library = await answer.json();
    ready = true;
  } catch (err) {
    console.warn('[boost] watchfolio', err);
  }
  painters.forEach((paint) => paint());
}

function wantButton(mal: string, title: () => { nomes: (string | undefined)[]; ano: number; tipo: 'serie' | 'filme' }) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'wf-want' });
  button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9"/><path d="m12.4 3.4 3.1 4"/><path class="wf-body" d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></g></svg><span></span>';
  const paint = () => {
    const saved = library[mal];
    button.setAttribute('aria-pressed', String(!!saved));
    button.lastElementChild!.textContent = saved ? say.added : say.add;
    button.title = saved ? `${say.added}: ${statuses[saved.status] ?? saved.status}` : say.add;
  };
  painters.push(paint);
  // "Name 3 Part 2" also goes as "Name Part 2": the library has the series, not its third season.
  const all = () => title().nomes.flatMap((n) => [n, n?.match(/ \d{1,2} Part \d/) && n.replace(/ \d{1,2}(?= Part \d)/, '')]).filter((n) => n).slice(0, 3) as string[];
  names[mal] = all;
  button.onclick = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    button.disabled = true;
    await loaded;
    if (!ready) await loadLibrary();
    const saved = library[mal];
    // Only "want to watch" can be undone here; anything already started stays as it is.
    if (saved && saved.status !== 'quero_ver') notice(button.title);
    else {
      try {
        const answer = await (await ask({ acao: 'quero_ver', ...title(), nomes: all(), mal, par: found[mal], valor: !saved })).json();
        if (answer.erro) notice(say[answer.erro as 'falhou'] ?? say.falhou);
        else {
          notice(say[answer.desfecho as 'falhou']);
          if (answer.id && !saved) {
            found[mal] = [answer.tipo, answer.id];
            localStorage.setItem(FOUND, JSON.stringify(found));
          }
          await loadLibrary();
        }
      } catch (err) {
        console.warn('[boost] watchfolio', err);
        notice(say.falhou);
      }
    }
    button.disabled = false;
  };
  paint();
  return button;
}

const year = (text?: string | null) => Number(text?.match(/\b(?:19|20)\d\d\b/)?.[0] ?? 0);
const malId = (url?: string) => url?.match(/\/anime\/(\d+)\//)?.[1];

const side = document.querySelector('body:not(.ownlist) .leftside');
const here = malId(location.pathname);
if (side && here) {
  const info = (label: string) => [...side.querySelectorAll('.spaceit_pad')].map((n) => n.textContent!.replace(/\s+/g, ' ').trim()).find((t) => t.startsWith(`${label}: `))?.slice(label.length + 2);
  const button = wantButton(here, () => ({
    nomes: [info('English'), document.querySelector('h1.title-name')?.textContent?.trim()],
    ano: year(info('Aired')),
    tipo: info('Type') === 'Movie' ? 'filme' : 'serie',
  }));
  (document.getElementById('broadcast-block') ?? side.firstElementChild!).after(button);
}

for (const card of document.querySelectorAll<HTMLElement>('.js-seasonal-anime')) {
  const link = card.querySelector<HTMLAnchorElement>('.link-title');
  const id = malId(link?.href);
  if (!id) continue;
  card.querySelector('.image')?.append(wantButton(id, () => ({
    nomes: [card.querySelector('.h3_anime_subtitle')?.textContent?.trim(), link!.textContent?.trim()],
    ano: Number(card.querySelector('.js-start_date')?.textContent?.slice(0, 4)) || 0,
    tipo: card.classList.contains('js-anime-type-3') ? 'filme' : 'serie',
  })));
}

for (const row of document.querySelectorAll('.top-ranking-table .ranking-list')) {
  const link = row.querySelector<HTMLAnchorElement>('h3 a');
  const id = malId(link?.href);
  if (!id) continue;
  const about = row.querySelector('.information')?.textContent?.trim() ?? '';
  row.querySelector('.title')!.append(wantButton(id, () => ({
    nomes: [link!.textContent?.trim()],
    ano: year(about),
    tipo: about.startsWith('Movie') ? 'filme' : 'serie',
  })));
}

const loaded = painters.length ? loadLibrary() : Promise.resolve();
