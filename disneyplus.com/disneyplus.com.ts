// Boost do Disney+: home só com o que é seu, série em abas e lista, e player com velocidade, pulos e episódios.

const T = { all: 'Mostrar todas as fileiras', less: 'Mostrar só as minhas', seasons: 'Temporadas', episodes: 'Episódios', tracks: 'Áudio e legendas', playing: 'Assistindo agora', watching: 'Você está assistindo', speed: 'Velocidade', skip: { intro: 'Pular abertura', recap: 'Pular recap', credits: 'Pular encerramento' }, remain: (n: number) => (n ? `${n === 1 ? 'falta' : 'faltam'} ${n} nesta temporada` : 'último da temporada') };

const flag = (key: string) => localStorage.getItem(key) === '1';
const flip = (key: string) => localStorage.setItem(key, flag(key) ? '0' : '1');
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

// ---- API do site ----
// O acesso é o que o próprio site guarda; é lido a cada pedido, porque vence, e só vai para a API da Disney.
const BASE = location.pathname.match(/^\/[a-z]{2}(?:-[a-z0-9]{2,3})?(?=\/|$)/)?.[0] ?? '';
const nativeFetch = window.fetch;
// O site renova o acesso a cada 4 horas e não grava o novo no localStorage: o que vale é o das chamadas dele. Fica só na memória.
let bearer = '';
const keepToken = (value: string | null | undefined) => { if (value?.startsWith('Bearer ')) bearer = value.slice(7); };
window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
  if (/\.bamgrid\.com\/(?:explore|v\d+\/playback)/.test(input instanceof Request ? input.url : String(input))) {
    keepToken(new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('authorization'));
  }
  return nativeFetch.call(this, input, init);
};
const nativeHeader = XMLHttpRequest.prototype.setRequestHeader;
XMLHttpRequest.prototype.setRequestHeader = function (name: string, value: string) {
  if (/^authorization$/i.test(name)) keepToken(value);
  return nativeHeader.call(this, name, value);
};
function accessToken(): string {
  if (bearer) return bearer;
  const key = Object.keys(localStorage).find((k) => k.startsWith('__bam_sdk_access--'));
  const { token, issuedAt, expiresIn } = (key && JSON.parse(localStorage.getItem(key)!)?.context) || {};
  if (!token || Date.now() > issuedAt + expiresIn * 1000) throw new Error('sem acesso');
  return token;
}
async function api(path: string) {
  const token = accessToken();
  // A versão no endereço muda com o site: usa a última que ele pediu.
  const version = performance.getEntriesByType('resource').map((r) => r.name.match(/\/explore\/(v1\.\d+)\/(?:page|globalNav|deeplink)/)?.[1]).filter(Boolean).at(-1) ?? 'v1.21';
  const res = await nativeFetch(`https://disney.api.edge.bamgrid.com/explore/${version}/${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status} em ${path.split('?')[0]}`);
  return (await res.json()).data;
}
const PAGE = 'disableSmartFocus=true&enhancedContainersLimit=1&limit=15';

// ---- capas menores ----
// O site pede 800 px para cartões de até 300. Trocar antes de a imagem ser pedida evita baixar duas vezes.
const CARD = Math.min(800, Math.ceil(480 * Math.max(1, devicePixelRatio)));
const smaller = (url: string) => url.replace(/([?&]width=)800\b/, `$1${CARD}`).replace(/([?&]max=)800(%7C|\|)450\b/, (_, a, b) => `${a}${CARD}${b}${Math.round(CARD * 0.5625)}`);
const sized = (value: unknown) => (String(value).includes('/ripcut-delivery/') ? smaller(String(value)) : value) as string;
const setAttribute = HTMLImageElement.prototype.setAttribute;
HTMLImageElement.prototype.setAttribute = function (name: string, value: string) {
  return setAttribute.call(this, name, name === 'src' ? sized(value) : value);
};
const srcOf = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
Object.defineProperty(HTMLImageElement.prototype, 'src', { ...srcOf, set(value) { srcOf.set!.call(this, sized(value)); } });

// ---- home ----
// As fileiras chegam sem nome e só carregam perto da tela. Pelos ids da API dá para esconder as outras desde o começo.
const ROWS = 'dp-fileiras';
type Rows = { at: number; ids: string[] };
const atHome = () => /^(?:\/[a-z]{2}(?:-[a-z0-9]{2,3})?)?\/home\/?$/.test(location.pathname);
let rows: Rows = JSON.parse(localStorage.getItem(ROWS) ?? '{"at":0,"ids":[]}');

/** Continue assistindo, pelo estilo, e a sua lista, pelo mesmo nome que ela tem no menu. */
function pickRows(containers: any[], listName: string): string[] {
  const list = containers.find((c) => listName && c.visuals?.name === listName);
  return [containers.find((c) => c.style?.name === 'continue_watching'), list].flatMap((c) => (c?.id ? [c.id] : []));
}

function paintRows() {
  document.getElementById('dp-css')?.remove();
  // Ordens ímpares: a 2, entre Continue Assistindo (1) e Minha Lista (3), fica livre para fileiras somadas (dp-extra).
  // A ordem das outras (9) fica aqui, e não no estilo.css: lá o !important venceria estas.
  const ids = rows.ids.filter((id) => /^[\w-]+$/.test(id));
  if (!ids.length) return;
  const box = '#explore-ui-main-content-container', row = (id: string) => `:has([data-set-id="${id}"])`;
  document.documentElement.append(el('style', { id: 'dp-css', textContent: `html.dp-home:not(.dp-tudo) ${box}:has(${ids.map((id) => `[data-set-id="${id}"]`).join()}) > :not(#dp-mais, .dp-extra, :has([data-testid="hero-carousel-shelf"]), ${ids.map(row).join(', ')}) { display: none !important; }\nhtml.dp-home ${box} > * { order: 9; }\n${ids.map((id, i) => `html.dp-home ${box} > ${row(id)} { order: ${i * 2 + 1} !important; }`).join('\n')}` }));
}
paintRows();

let asking = false;
async function loadRows() {
  const listName = document.querySelector('nav a[href$="/browse/watchlist"]')?.getAttribute('aria-label') ?? '';
  if (asking || !listName || Date.now() - rows.at < 864e5) return;
  asking = true;
  try {
    const { deeplink } = await api('deeplink?refId=home&refIdType=deeplinkId');
    const { page } = await api(`page/${deeplink.actions[0].pageId}?${PAGE}`);
    rows = { at: Date.now(), ids: pickRows(page.containers, listName) };
    localStorage.setItem(ROWS, JSON.stringify(rows));
    paintRows();
    home();
  } catch (err) {
    console.warn('[boost] fileiras', err);
    // Sem a resposta, a home fica como o site a manda.
    await new Promise((done) => setTimeout(done, 10_000));
  } finally {
    asking = false;
  }
}

// O que roda a cada conferida da home; um código somado depois deste entra por aqui.
const homeSteps: (() => void)[] = [home];
const checkHome = () => homeSteps.forEach((step) => step());
function home() {
  const root = document.documentElement;
  root.classList.toggle('dp-home', atHome());
  if (!atHome()) return;
  loadRows();
  const box = document.getElementById('explore-ui-main-content-container');
  if (!box || !rows.ids.length || document.getElementById('dp-mais')) return;
  root.classList.toggle('dp-tudo', flag('dp-tudo'));
  const label = () => (flag('dp-tudo') ? T.less : T.all);
  const button = el('button', { type: 'button', textContent: label(), onclick: () => {
    flip('dp-tudo');
    root.classList.toggle('dp-tudo', flag('dp-tudo'));
    button.textContent = label();
  } });
  box.append(el('div', { id: 'dp-mais' }, button));
}

// ---- série ----
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let choosing = false;
// O menu do site só tem as temporadas enquanto está aberto. Ele abre escondido, para ler os nomes ou escolher um.
async function withSeasons(menu: HTMLElement, use: (options: HTMLElement[]) => void) {
  while (choosing) await wait(30);
  choosing = true;
  try {
    // Espera o clique da pessoa terminar: se o menu abrir durante ele, o site o trata como clique fora e fecha.
    await wait(0);
    const trigger = menu.querySelector<HTMLElement>('[data-testid="dropdown-button"]');
    const find = () => [...menu.querySelectorAll<HTMLElement>('[role="option"]')];
    if (!find().length) trigger?.click();
    for (let i = 0; i < 20 && !find().length; i++) await wait(50);
    use(find());
    await wait(50);
    if (find().length) trigger?.click();
  } finally {
    choosing = false;
  }
}

function seasonTabs() {
  const menu = document.querySelector<HTMLElement>('[data-testid="details-tabs-container"] [data-testid="dropdown"]');
  const old = document.querySelector<HTMLElement>('.dp-abas');
  if (!menu) return void old?.remove();
  const now = menu.querySelector('[data-testid="dropdown-button"]')?.textContent?.trim();
  if (old?.dataset.page === location.pathname) {
    menu.classList.add('dp-menu');
    if (!choosing) for (const tab of old.querySelectorAll('button')) if ((tab.ariaCurrent === 'true') !== (tab.textContent === now)) tab.ariaCurrent = tab.textContent === now ? 'true' : null;
    return;
  }
  if (choosing) return;
  const page = location.pathname;
  withSeasons(menu, (options) => {
    if (!options.length || location.pathname !== page) return;
    const list = el('ul', {}, ...options.map((option) => {
      const name = option.textContent?.trim() ?? '';
      const tab = el('button', { type: 'button', textContent: name, onclick: () => {
        withSeasons(menu, (fresh) => fresh.find((o) => o.textContent?.trim() === name)?.click());
        tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      } });
      if (name === now) tab.ariaCurrent = 'true';
      return el('li', {}, tab);
    }));
    document.querySelector('.dp-abas')?.remove();
    const nav = el('nav', { className: 'dp-abas', ariaLabel: T.seasons }, list);
    nav.dataset.page = page;
    // A roda do mouse anda de lado quando as abas não cabem.
    list.addEventListener('wheel', (e) => {
      if (e.deltaX || list.scrollWidth <= list.clientWidth) return;
      const before = list.scrollLeft;
      list.scrollLeft += e.deltaY;
      if (list.scrollLeft !== before) e.preventDefault();
    }, { passive: false });
    menu.before(nav);
    const current = list.querySelector<HTMLElement>('[aria-current]');
    if (current) list.scrollLeft = current.offsetLeft - list.clientWidth / 2;
  });
}

// shortcut: a cena vem do episódio já listado na página (os 15 primeiros da temporada). Fora deles fica o botão do site; buscar na API se fizer falta.
function resumeCard() {
  const link = document.querySelector<HTMLAnchorElement>('[data-testid="details-featured-actions"] > a[data-testid="playback-action-button"]');
  const id = link?.pathname.split('/').pop();
  const old = link?.querySelector<HTMLElement>('.dp-cena');
  if (!link || !id || old?.dataset.id === id) return;
  const src = document.querySelector<HTMLImageElement>(`[data-testid="set-grid"] [data-item-id="${CSS.escape(id)}"] img`)?.src;
  old?.remove();
  if (!src) return;
  const box = el('span', { className: 'dp-cena' }, el('img', { src, alt: '' }));
  box.dataset.id = id;
  link.append(box);
}

let dressing = false;
new MutationObserver(() => {
  if (dressing) return;
  dressing = true;
  const run = () => {
    dressing = false;
    checkHome();
    seasonTabs();
    resumeCard();
  };
  // Aba escondida não tem requestAnimationFrame. No player, com folga, para não pesar no vídeo.
  if (document.hidden || playing()) setTimeout(run, 200);
  else requestAnimationFrame(run);
}).observe(document.documentElement, { childList: true, subtree: true });

// ---- player: estilo ----
// Cada peça do player é um shadow DOM, onde o CSS da página não chega. A mesma folha entra em todas, e :host() diz de quem é a regra.
const icon = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`)}")`;
const ten = (x: number) => `<text x='${x}' y='15.6' font-size='7.6' font-weight='700' font-family='Arial' text-anchor='middle' fill='#000' stroke='none'>10</text>`;
const SPEAKER = `<path fill='#000' d='M4 9.5h3.2L12 5.5v13l-4.8-4H4z'/>`;
const ICONS: Record<string, string> = {
  'play-button': `<path fill='#000' d='M7 4.8v14.4L19 12z'/>`,
  'pause-button': `<path fill='#000' d='M7 5h2.6v14H7zM14.4 5H17v14h-2.6z'/>`,
  'quick-rw': `<path d='M4.2 8.2A9 9 0 1 1 3 12.6'/><path d='M4 3.6v4.8h4.8'/>${ten(12.2)}`,
  'quick-fast-forward-icon': `<path d='M19.8 8.2A9 9 0 1 0 21 12.6'/><path d='M20 3.6v4.8h-4.8'/>${ten(11.8)}`,
  'toggle-mute-button.volume-unmuted': `${SPEAKER}<path d='M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2'/>`,
  'toggle-mute-button.volume-muted': `${SPEAKER}<path d='M16 9.5l5 5M21 9.5l-5 5'/>`,
  'play-next': `<path fill='#000' d='M5 5v14l10.5-7z'/><path d='M19 5v14'/>`,
  'settings-modal-control-button': `<path d='M3 7h9M18 7h3M3 17h3M12 17h9'/><circle cx='15' cy='7' r='2.6'/><circle cx='9' cy='17' r='2.6'/>`,
  'fullscreen-icon': `<path d='M9 4H6a2 2 0 0 0-2 2v3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M15 20h3a2 2 0 0 0 2-2v-3'/>`,
  'exit-fullscreen-icon': `<path d='M9 4v3a2 2 0 0 1-2 2H4M20 9h-3a2 2 0 0 1-2-2V4M4 15h3a2 2 0 0 1 2 2v3M15 20v-3a2 2 0 0 1 2-2h3'/>`,
  'dp-faixas': `<rect x='3' y='5' width='18' height='14' rx='2.5'/><path d='M7 11h4M14 11h3M7 15h7'/>`,
  'dp-eps': `<rect x='3' y='9' width='13' height='10' rx='2'/><path d='M7 5.5h12a2 2 0 0 1 2 2V15'/>`,
};
const PLAYER_CSS = `
:host(main-app-controls-overlay) .video-content-wash { background: linear-gradient(#000b, #0000 24%, #0000 62%, #000d) !important; }
/* Os botões nos mesmos lugares da barra comum e da Crunchyroll: um a cada 60px, a partir de 74px de cada lado. */
:host(main-app-controls-overlay) .controls-sub-footer { min-height: 72px; }
:host(main-app-controls-overlay) :is(toggle-play-pause, quick-rewind, quick-fast-forward, toggle-mute-button, play-next, toggle-fullscreen, toggle-mini-player, .dp-eps, .dp-faixas) { position: absolute !important; bottom: 36px; margin: 0 !important; }
:host(main-app-controls-overlay) toggle-play-pause { left: 38px; bottom: 16px !important; }
:host(main-app-controls-overlay) quick-rewind { left: 118px; }
:host(main-app-controls-overlay) quick-fast-forward { left: 178px; }
:host(main-app-controls-overlay) toggle-mute-button { left: 238px; }
:host(main-app-controls-overlay) toggle-fullscreen { right: 58px; }
:host(main-app-controls-overlay) toggle-mini-player { right: 174px; bottom: 32px !important; }
:host(main-app-controls-overlay) .dp-faixas { right: 238px; }
:host(main-app-controls-overlay) .dp-eps { right: 298px; }
:host(main-app-controls-overlay) play-next { right: 358px; }
/* Este não pode sair do fluxo: o menu dele se posiciona pelo player. */
:host(main-app-controls-overlay) settings-modal-control { margin: 0 82px -30px 0 !important; }
${Object.entries(ICONS).map(([name, body]) => `button.${name} { -webkit-mask-image: ${icon(body)} !important; mask-image: ${icon(body)} !important; mask-size: contain !important; mask-repeat: no-repeat !important; mask-position: center !important; }`).join('\n')}
button.control { transition: transform .15s; }
button.control:hover { transform: scale(1.15); }
button:is(.dp-eps, .dp-faixas) { width: 32px; height: 32px; padding: 0; border: 0; background: #fff; cursor: pointer; pointer-events: auto; }
button:is(.dp-eps, .dp-faixas):focus-visible, .dp-vel button:focus-visible { outline: 2px solid #3cd3ee; outline-offset: 2px; }
:host(main-settings-view) .settings-main-menu { max-height: calc(100vh - 240px) !important; overflow: hidden auto !important; scrollbar-width: thin; scrollbar-color: #fff5 transparent; }
.dp-vel { padding: 8px 16px; color: #fff; font: 16px/24px Inspire, Arial, sans-serif; }
.dp-vel div { display: flex; justify-content: space-between; margin: 6px -6px 0; }
.dp-vel button { min-width: 30px; height: 30px; padding: 0 5px; border: 0; border-radius: 15px; background: none; color: #c8c9cc; font: 600 13px/30px Inspire, Arial, sans-serif; cursor: pointer; }
.dp-vel button:hover { color: #fff; background: #fff2; }
.dp-vel button[aria-checked="true"] { background: #fff; color: #17171b; }
.dp-pula i { width: 18px; height: 18px; border: 1.5px solid #c8c9cc; border-radius: 5px; box-sizing: border-box; }
.dp-pula[aria-checked="true"] i { border-color: #fff; background: #fff ${icon("<path stroke-width='3' d='M6 12.5l4 4 8-9'/>")} center / 14px no-repeat; }
@media (prefers-reduced-motion: reduce) { button.control:hover { transform: none; } }
`;
const sheet = new CSSStyleSheet();
sheet.replaceSync(PLAYER_CSS);

// As peças nascem e somem com os controles, então as que interessam são anotadas ao nascer.
const parts = new Map<string, Set<Element>>([['main-app-controls-overlay', new Set()], ['main-settings-view', new Set()]]);
const attachShadow = Element.prototype.attachShadow;
Element.prototype.attachShadow = function (init: ShadowRootInit) {
  const root = attachShadow.call(this, init);
  if (this.localName.includes('-')) {
    parts.get(this.localName)?.add(this);
    // Depois das folhas do próprio componente, que ele põe logo em seguida e que apagariam esta.
    queueMicrotask(() => (root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]));
  }
  return root;
};
const alive = (name: string) => [...parts.get(name)!].filter((node) => node.isConnected || !parts.get(name)!.delete(node));

// ---- player: velocidade e pulos ----
const playing = () => location.pathname.match(/\/play\/([\w-]+)/)?.[1] ?? '';
const player = () => document.querySelector('disney-web-player') as (HTMLElement & { mediaPlayer?: any }) | null;
const inPage = () => document.querySelector<HTMLVideoElement>('video.hive-video');
const RATES = [1, 1.25, 1.5, 2, 3, 4, 8, 16];
// Na sessão, porque a lista de episódios recarrega a página.
let speed = Number(sessionStorage.getItem('dp-vel')) || 1;

const SKIPS = ['intro', 'recap', 'credits'] as const;
type Kind = (typeof SKIPS)[number];
type Skip = { kind: Kind; start: number; end: number };

/** Os trechos que a própria Disney marca, em ms. O encerramento vai até a cena depois dos créditos ou, sem ela, até o aviso do próximo. */
function readSkips(marks: { label: string; startPositionMs: number }[]): Skip[] {
  const at = (...labels: string[]) => labels.map((label) => marks.find((m) => m.label === label)?.startPositionMs).find((ms) => ms !== undefined) ?? NaN;
  const all: Skip[] = [
    { kind: 'intro', start: at('intro_start'), end: at('intro_end') },
    { kind: 'recap', start: at('recap_start'), end: at('recap_end') },
    { kind: 'credits', start: at('FFEC'), end: at('LFEC', 'tag_start', 'up_next') },
  ];
  return all.filter((s) => s.end > s.start);
}

/** O trecho ligado em que o vídeo está. Cada um pula uma vez: quem volta para ver a abertura, vê. */
function dueSkip(list: Skip[], ms: number, done: Set<Kind>, on: (kind: Kind) => boolean) {
  return list.find((s) => !done.has(s.kind) && on(s.kind) && s.start <= ms && ms < s.end - 1000);
}

let skipped = { id: '', done: new Set<Kind>() };
setInterval(() => {
  const id = playing(), video = inPage(), media = player()?.mediaPlayer;
  if (!id || !video || !media) return;
  // O site volta a taxa para 1 ao trocar de episódio.
  if (speed !== 1 && video.playbackRate !== speed) video.playbackRate = speed;
  if (skipped.id !== id) skipped = { id, done: new Set() };
  const line = media.getState?.()?.player?.core?.timeline;
  if (video.paused || video.seeking || !line?.markers) return;
  // Os marcadores chegam aos poucos, então são lidos a cada vez.
  const skip = dueSkip(readSkips(line.markers.editorial ?? []), line.timeline.playheadPositionMs, skipped.done, (kind) => flag(`dp-pula-${kind}`));
  if (!skip) return;
  skipped.done.add(skip.kind);
  media.seek(skip.end);
}, 250);

/** Enter e espaço valem como clique, sem chegar aos atalhos do player. */
const quiet = (node: HTMLElement) => node.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation());

function settingsRows() {
  for (const view of alive('main-settings-view')) {
    const menu = view.shadowRoot!.querySelector('.settings-main-menu');
    if (!menu || menu.querySelector('.dp-vel')) continue;
    const rates = RATES.map((rate) => {
      const b = el('button', { type: 'button', textContent: `${rate}x`, ariaChecked: String(rate === speed), onclick: () => {
        speed = rate;
        sessionStorage.setItem('dp-vel', String(rate));
        const video = inPage();
        if (video) video.playbackRate = rate;
        for (const other of rates) other.ariaChecked = String(other === b);
      } });
      b.setAttribute('role', 'menuitemradio');
      return b;
    });
    const group = el('div', { ariaLabel: T.speed }, ...rates);
    group.setAttribute('role', 'group');
    const box = el('div', { className: 'dp-vel' }, el('span', { textContent: T.speed }), group);
    const skips = SKIPS.map((kind) => {
      const key = `dp-pula-${kind}`;
      const row = el('button', { type: 'button', className: 'settings-nav-item dp-pula', ariaChecked: String(flag(key)), onclick: () => {
        flip(key);
        row.ariaChecked = String(flag(key));
      } }, el('span', { className: 'settings-nav-item__label locale-body-large', textContent: T.skip[kind] }), el('i'));
      row.setAttribute('role', 'menuitemcheckbox');
      return row;
    });
    for (const node of [box, ...skips]) quiet(node);
    menu.append(box, ...skips);
  }
}

// ---- player: episódios da temporada ----
type Listed = { id: string; show: string; title: string; about: string; image: string; minutes: number };
type Season = { at: number; eps: Listed[] };
const seasonInfo = new Map<string, Season | undefined>();

const listed = (item: any): Listed => {
  const v = item.visuals ?? {}, image = v.artwork?.standard?.thumbnail?.['1.78']?.imageId;
  return { id: item.id, show: v.title ?? '', title: v.fullEpisodeTitle ?? v.episodeTitle ?? '', about: v.description?.medium ?? v.description?.brief ?? '', image: image ? `https://disney.images.edge.bamgrid.com/ripcut-delivery/v2/variant/disney/${image}/compose?format=webp&width=480` : '', minutes: Math.round((v.durationMs ?? 0) / 60000) };
};

async function seasonItems(id: string) {
  const items: any[] = [];
  for (let more = true; more;) {
    const { season } = await api(`season/${id}?limit=24&offset=${items.length}`);
    items.push(...season.items);
    more = season.pagination?.hasMore && season.items.length > 0;
  }
  return items;
}

async function loadSeason(id: string) {
  seasonInfo.set(id, undefined);
  try {
    const { deeplink } = await api(`deeplink?action=playback&refId=${id}&refIdType=deeplinkId`);
    const action = deeplink.actions.find((a: any) => a.type === 'playback');
    const series = action?.partnerFeed?.evaSeriesEntityId;
    // Filme não tem temporada.
    if (!series) return;
    const { page } = await api(`page/entity-${series}?${PAGE}`);
    const seasons: any[] = page.containers.flatMap((c: any) => c.seasons ?? []);
    // A resposta não diz a temporada do episódio, só o nome interno ("Bleach - s1e1"). Começa por ela e, se não for, olha as outras.
    const number = action.internalTitle?.match(/\bs(\d+)e\d+/i)?.[1];
    const likely = (s: any) => Number(s.visuals?.name?.match(/\d+/)?.[0] === number);
    for (const season of [...seasons].sort((a, b) => likely(b) - likely(a))) {
      const eps = (await seasonItems(season.id)).map(listed), at = eps.findIndex((e) => e.id === id);
      if (at < 0) continue;
      seasonInfo.set(id, { at, eps });
      return;
    }
  } catch (err) {
    console.warn('[boost] episódios', err);
    setTimeout(() => seasonInfo.delete(id), 10_000);
  }
}

// O elemento fixo do player: acima do resto da página e dentro do que vai para a tela cheia.
const stage = () => document.querySelector<HTMLElement>('dwp-player-everywhere') ?? player();

function closeList() {
  document.getElementById('dp-lista')?.remove();
}

function openList(id: string, { at, eps }: Season) {
  const list = el('ul', {}, ...eps.map((ep, i) => {
    const link = el('a', { href: `${BASE}/play/${ep.id}`, onclick: (e) => {
      // Link comum, que recarrega: trocar o endereço com o player aberto faz o site voltar para a página da série.
      if (i !== at) return;
      e.preventDefault();
      closeList();
    } }, el('img', { src: ep.image, alt: '', loading: 'lazy' }),
      el('div', {}, el('b', { textContent: ep.title }), el('small', { textContent: [i === at && T.playing, ep.minutes && `${ep.minutes} min`].filter(Boolean).join(' · ') }), el('p', { textContent: ep.about })));
    if (i === at) link.ariaCurrent = 'true';
    return el('li', {}, link);
  }));
  const panel = el('section', { id: 'dp-lista', ariaLabel: T.episodes }, el('header', {}, el('h2', { textContent: T.episodes }), el('span', { textContent: T.remain(eps.length - 1 - at) })), list);
  panel.dataset.id = id;
  panel.setAttribute('role', 'dialog');
  // Setas e espaço rolam a lista, e o clique não pausa o vídeo.
  for (const type of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick']) panel.addEventListener(type, (e) => e.stopPropagation());
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') closeList();
  };
  stage()?.append(panel);
  const current = list.querySelector<HTMLElement>('[aria-current]')!;
  current.focus({ preventScroll: true });
  // O atual no topo: embaixo dele ficam os próximos.
  list.scrollTop = current.offsetTop;
}
addEventListener('pointerdown', (e) => {
  const inside = e.composedPath().some((n) => n instanceof Element && (n.id === 'dp-lista' || n.classList.contains('dp-eps')));
  if (!inside) closeList();
}, true);

function episodesButton(id: string) {
  const info = seasonInfo.get(id);
  // O player tem uma cópia da barra para cada largura.
  for (const overlay of alive('main-app-controls-overlay')) for (const bar of overlay.shadowRoot!.querySelectorAll('.experience-controls, .experience-controls-narrow')) {
    const settings = bar.querySelector('settings-modal-control');
    // Áudio e legenda moram nas configurações; este botão abre o mesmo menu, no lugar em que os outros sites têm o deles.
    if (settings && !bar.querySelector('.dp-faixas')) {
      const tracks = el('button', { type: 'button', className: 'dp-faixas control', title: T.tracks, ariaLabel: T.tracks, onclick: (e) => {
        e.stopPropagation();
        setTimeout(() => settings.shadowRoot?.querySelector('button')?.click());
      } });
      quiet(tracks);
      settings.before(tracks);
    }
    const old = bar.querySelector<HTMLElement>('.dp-eps');
    if (old?.dataset.id === id) continue;
    old?.remove();
    if (!info) continue;
    const label = `${T.episodes} · ${T.remain(info.eps.length - 1 - info.at)}`;
    const button = el('button', { type: 'button', className: 'dp-eps control', title: label, ariaLabel: label, onclick: (e) => {
      e.stopPropagation();
      if (document.getElementById('dp-lista')) closeList();
      else openList(id, info);
    } });
    button.dataset.id = id;
    quiet(button);
    bar.insertBefore(button, bar.querySelector('settings-modal-control'));
  }
}

let moved = Date.now();
for (const type of ['mousemove', 'pointerdown', 'keydown']) addEventListener(type, (e) => {
  // O Chromium também manda movimentos parados, por conta própria.
  if (e instanceof MouseEvent && type === 'mousemove' && !e.movementX && !e.movementY) return;
  moved = Date.now();
  document.getElementById('dp-pausa')?.classList.remove('ativa');
}, true);

const menuOpen = () => alive('main-app-controls-overlay').some((o) => o.shadowRoot!.querySelector('.settings-open'));

// Pausado e com o mouse parado por 3 segundos: mostra série, episódio e resumo.
function pauseCard(id: string) {
  const video = inPage(), info = seasonInfo.get(id), ep = info?.eps[info.at];
  if (!video?.paused || video.ended || !video.currentTime || document.getElementById('dp-lista') || menuOpen()) moved = Date.now();
  let box = document.getElementById('dp-pausa');
  if (!ep) return void box?.remove();
  if (!box) stage()?.append((box = el('div', { id: 'dp-pausa' })));
  if (box && box.dataset.id !== id) {
    box.dataset.id = id;
    box.replaceChildren(el('small', { textContent: T.watching }), el('strong', { textContent: ep.show }), el('b', { textContent: ep.title }), el('p', { textContent: ep.about }));
  }
  box?.classList.toggle('ativa', Date.now() - moved > 3000);
}

setInterval(() => {
  const id = playing();
  if (document.getElementById('dp-lista')?.dataset.id !== id) closeList();
  if (!id) return void document.getElementById('dp-pausa')?.remove();
  if (!seasonInfo.has(id)) loadSeason(id);
  settingsRows();
  episodesButton(id);
  pauseCard(id);
}, 200);
checkHome();
