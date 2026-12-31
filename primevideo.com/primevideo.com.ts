// Partes que os Boosts de streaming dividem. O monta.py põe este arquivo antes do modelo.ts de quem tem "usa comum" na primeira linha.

const W = { episodes: 'Episódios', playing: 'Assistindo agora', watching: 'Você está assistindo', speed: 'Velocidade', play: 'Reproduzir', pause: 'Pausar', back: 'Voltar 10 segundos', ahead: 'Avançar 10 segundos', mute: 'Som', volume: 'Volume', nextEp: 'Próximo episódio', tracks: 'Áudio e legendas', settings: 'Ajustes', pip: 'Picture-in-picture', full: 'Tela cheia', skip: { intro: 'Pular abertura', recap: 'Pular recap', credits: 'Pular encerramento' }, remain: (n: number) => (n ? `${n === 1 ? 'falta' : 'faltam'} ${n} nesta temporada` : 'último da temporada') };

const flag = (key: string) => localStorage.getItem(key) === '1';
const flip = (key: string) => localStorage.setItem(key, flag(key) ? '0' : '1');
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const nativeFetch = window.fetch;
// O que roda a cada conferida da home; um código somado depois deste entra por aqui.
const homeSteps: (() => void)[] = [];

// ---- player ----
type Listed = { id: string; show: string; title: string; about: string; image: string; minutes: number; href: string };
type Season = { at: number; eps: Listed[] };
type Kind = keyof typeof W.skip;

/** `skips` e `site` acham os botões que o próprio site mostra; `info` devolve a temporada do que toca, ou nada se for filme. */
const RATES = [0.75, 1, 1.25, 1.5, 2, 3, 4, 8, 16];
function playerKit(o: { id: () => string; video: () => HTMLVideoElement | null; stage: () => HTMLElement | null; shown: () => boolean; title: () => string[]; seek: (seconds: number) => void; site: Partial<Record<'next' | 'tracks' | 'pip' | 'full' | 'xray', () => HTMLElement | null | undefined>>; skips: Partial<Record<Kind, () => HTMLElement | null | undefined>>; info: (id: string) => Promise<Season | undefined>; busy?: () => boolean }) {
  const seasons = new Map<string, Season | undefined>();
  // Na sessão, porque a lista de episódios recarrega a página. 0 deixa a velocidade com o site.
  let speed = Number(sessionStorage.getItem('wf-vel')) || 0;
  let clicked = { id: '', done: new Set<Kind>() };
  let moved = Date.now();

  /** Enter e espaço valem como clique, sem chegar aos atalhos do player. */
  const quiet = <E extends HTMLElement>(node: E) => {
    node.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation());
    return node;
  };
  const setSpeed = (rate: number) => {
    const video = o.video();
    if (video) video.playbackRate = rate;
    speed = rate;
    sessionStorage.setItem('wf-vel', String(rate));
  };

  function speedRow() {
    const now = o.video()?.playbackRate;
    const buttons = RATES.map((rate) => el('button', { type: 'button', textContent: `${rate}x`, ariaPressed: String(rate === now), onclick: () => {
      setSpeed(rate);
      buttons.forEach((b, i) => (b.ariaPressed = String(RATES[i] === rate)));
    } }));
    const group = el('div', { ariaLabel: W.speed }, ...buttons);
    group.setAttribute('role', 'group');
    return quiet(el('div', { className: 'wf-vel' }, el('span', { textContent: W.speed }), group));
  }
  function skipRows() {
    return (Object.keys(o.skips) as Kind[]).map((kind) => {
      const key = `wf-pula-${kind}`;
      const row = el('button', { type: 'button', className: 'wf-pula', ariaChecked: String(flag(key)), onclick: () => {
        flip(key);
        row.ariaChecked = String(flag(key));
      } }, el('span', { textContent: W.skip[kind] }), el('i'));
      row.setAttribute('role', 'menuitemcheckbox');
      return quiet(row);
    });
  }

  // Setas e espaço não chegam ao player, e o clique não pausa o vídeo.
  const POINTER = ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick'];
  const closeList = () => document.querySelectorAll('#wf-lista, #wf-ajustes').forEach((panel) => panel.remove());
  function openPanel(panel: HTMLElement, id: string) {
    closeList();
    panel.dataset.id = id;
    panel.setAttribute('role', 'dialog');
    for (const type of POINTER) panel.addEventListener(type, (e) => e.stopPropagation());
    panel.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') closeList();
    };
    o.stage()?.append(panel);
  }
  function openList(id: string, { at, eps }: Season) {
    const list = el('ul', {}, ...eps.map((ep, i) => {
      const link = el('a', { href: ep.href, onclick: (e) => {
        if (i !== at) return;
        e.preventDefault();
        closeList();
      } }, el('img', { src: ep.image, alt: '', loading: 'lazy' }),
        el('div', {}, el('b', { textContent: ep.title }), el('small', { textContent: [i === at && W.playing, ep.minutes && `${ep.minutes} min`].filter(Boolean).join(' · ') }), el('p', { textContent: ep.about })));
      if (i === at) link.ariaCurrent = 'true';
      return el('li', {}, link);
    }));
    const panel = el('section', { id: 'wf-lista', ariaLabel: W.episodes }, el('header', {}, el('h2', { textContent: W.episodes }), el('span', { textContent: W.remain(eps.length - 1 - at) })), list);
    openPanel(panel, id);
    const current = list.querySelector<HTMLElement>('[aria-current]')!;
    current.focus({ preventScroll: true });
    // O atual no topo: embaixo dele ficam os próximos.
    list.scrollTop = current.offsetTop;
  }
  addEventListener('pointerdown', (e) => {
    if (!e.composedPath().some((n) => n instanceof Element && ['wf-lista', 'wf-ajustes', 'wf-barra'].includes(n.id))) closeList();
  }, true);

  // A mesma barra em todos os sites, com a ordem e as medidas da Crunchyroll: play, 10 s e som à esquerda; o resto à direita. A do site fica escondida.
  let bar: HTMLElement | undefined, sync = () => {};
  function makeBar() {
    const press = (name: string, label: string, run: () => void) => quiet(el('button', { type: 'button', className: `wf-b wf-${name}`, title: label, ariaLabel: label, onclick: run }));
    const viaSite = (key: keyof typeof o.site, other?: () => void) => () => {
      closeList();
      const button = o.site[key]?.();
      // Fora deste clique: a Prime toma o clique que ainda corre como um clique fora do menu, e fecha o que acabou de abrir.
      if (button) setTimeout(() => button.click());
      else other?.();
    };
    const toggle = (panel: string, open: () => void) => () => (document.getElementById(panel) ? closeList() : open());
    const play = press('play', W.play, () => { const v = o.video(); if (v) v.paused ? v.play() : v.pause(); });
    const mute = press('som', W.mute, () => { const v = o.video(); if (v) v.muted = !v.muted; });
    const volume = document.createElement('input');
    Object.assign(volume, { type: 'range', min: '0', max: '1', step: '0.05', ariaLabel: W.volume, oninput: () => { const v = o.video(); if (v) { v.volume = Number(volume.value); v.muted = false; } } });
    quiet(volume);
    const title = el('div', { className: 'wf-titulo' });
    const next = press('proximo', W.nextEp, viaSite('next', () => { const info = seasons.get(o.id()), ep = info?.eps[info.at + 1]; if (ep) location.href = ep.href; }));
    const eps = press('eps', W.episodes, toggle('wf-lista', () => { const info = seasons.get(o.id()); if (info) openList(o.id(), info); }));
    const tracks = press('faixas', W.tracks, viaSite('tracks'));
    const settings = press('ajuste', W.settings, toggle('wf-ajustes', () => openPanel(el('section', { id: 'wf-ajustes', ariaLabel: W.settings }, speedRow(), ...skipRows()), o.id())));
    const pip = press('pip', W.pip, viaSite('pip', () => { if (document.pictureInPictureElement) document.exitPictureInPicture(); else o.video()?.requestPictureInPicture(); }));
    const full = press('cheia', W.full, viaSite('full', () => { if (document.fullscreenElement) document.exitFullscreen(); else o.stage()?.requestFullscreen(); }));
    const xray = press('xray', 'X-Ray', viaSite('xray'));
    const node = el('div', { id: 'wf-barra' }, play, press('menos', W.back, () => o.seek(-10)), press('mais', W.ahead, () => o.seek(10)), el('span', { className: 'wf-volume' }, mute, volume), title, ...(o.site.xray ? [xray] : []), next, eps, tracks, pip, settings, full);
    for (const type of POINTER) node.addEventListener(type, (e) => e.stopPropagation());
    sync = () => {
      const v = o.video(), info = seasons.get(o.id()), left = info ? info.eps.length - 1 - info.at : 0;
      if (!v) return;
      const label = v.paused ? W.play : W.pause, name = o.title().filter(Boolean).join(' · ');
      play.classList.toggle('tocando', !v.paused);
      if (play.title !== label) play.title = play.ariaLabel = label;
      mute.classList.toggle('mudo', v.muted || !v.volume);
      if (document.activeElement !== volume) volume.value = String(v.muted ? 0 : v.volume);
      if (name && title.textContent !== name) title.textContent = name;
      eps.hidden = !info;
      if (info) eps.title = `${W.episodes} · ${W.remain(left)}`;
      xray.hidden = !o.site.xray?.();
      next.hidden = !(left > 0 || o.site.next?.());
      full.classList.toggle('dentro', !!document.fullscreenElement);
    };
    return node;
  }
  /** Aparece com os controles do site, e fica enquanto houver painel aberto. */
  function showBar() {
    const stage = o.stage();
    if (!stage) return;
    bar ??= makeBar();
    if (bar.parentElement !== stage) stage.append(bar);
    bar.classList.toggle('ativa', o.shown() || !!document.querySelector('#wf-lista, #wf-ajustes'));
    sync();
  }

  for (const type of ['mousemove', 'pointerdown', 'keydown']) addEventListener(type, (e) => {
    // O Chromium também manda movimentos parados, por conta própria.
    if (e instanceof MouseEvent && type === 'mousemove' && !e.movementX && !e.movementY) return;
    moved = Date.now();
    document.getElementById('wf-pausa')?.classList.remove('ativa');
  }, true);

  // Pausado e com o mouse parado por 3 segundos: mostra série, episódio e resumo.
  function pauseCard(id: string, video: HTMLVideoElement) {
    const info = seasons.get(id), ep = info?.eps[info.at];
    if (!video.paused || video.ended || !video.currentTime || document.querySelector('#wf-lista, #wf-ajustes') || o.busy?.()) moved = Date.now();
    let box = document.getElementById('wf-pausa');
    if (!ep) return void box?.remove();
    if (!box) o.stage()?.append((box = el('div', { id: 'wf-pausa' })));
    if (box && box.dataset.id !== id) {
      box.dataset.id = id;
      box.replaceChildren(el('small', { textContent: W.watching }), el('strong', { textContent: ep.show }), el('b', { textContent: ep.title }), el('p', { textContent: ep.about }));
    }
    box?.classList.toggle('ativa', Date.now() - moved > 3000);
  }

  setInterval(() => {
    const id = o.id(), video = o.video();
    if (document.querySelector<HTMLElement>('#wf-lista, #wf-ajustes')?.dataset.id !== id) closeList();
    showBar();
    if (!id || !video) return void document.getElementById('wf-pausa')?.remove();
    // O site volta a velocidade ao trocar de episódio.
    if (speed && video.playbackRate !== speed) video.playbackRate = speed;
    if (!seasons.has(id)) {
      seasons.set(id, undefined);
      o.info(id).then((info) => seasons.set(id, info), (err) => {
        console.warn('[boost] episódios', err);
        setTimeout(() => seasons.delete(id), 10_000);
      });
    }
    // Cada trecho pula uma vez: quem volta para ver a abertura, vê.
    if (clicked.id !== id) clicked = { id, done: new Set() };
    if (!video.paused) for (const kind of Object.keys(o.skips) as Kind[]) {
      const button = flag(`wf-pula-${kind}`) && !clicked.done.has(kind) && o.skips[kind]!();
      if (!button) continue;
      clicked.done.add(kind);
      button.click();
    }
    pauseCard(id, video);
  }, 150);
}
// Boost da Prime Video, usa comum: diz em cada título se está no Prime, se vem de outra assinatura ou se é pago à parte.

// ---- acesso ----
type Access = { tone: 'prime' | 'canal' | 'gratis' | 'fora'; label: string };

/** A frase que o próprio site dá para a sua conta, em três respostas: incluso no Prime, de outra assinatura sua, ou fora. */
function access(type: string | undefined, message: string | undefined): Access | undefined {
  if (!type || !message) return;
  if (type !== 'Entitled') {
    const price = message.match(/R\$\s?[\d.,]*\d/)?.[0];
    const ways = [/assin|teste/i.test(message) && (/teste/i.test(message) ? 'assinatura com teste grátis' : 'assinatura à parte'), /alug/i.test(message) ? 'aluguel' : /compr/i.test(message) && 'compra'].filter(Boolean).join(' ou ');
    return { tone: 'fora', label: `Não incluso: ${ways || message}${price ? ` a partir de ${price}` : ''}` };
  }
  if (/gratuito|grátis/i.test(message)) return { tone: 'gratis', label: `Não incluso: ${message.charAt(0).toLowerCase()}${message.slice(1)}` };
  if (/\bno Prime\b/i.test(message)) return { tone: 'prime', label: 'Incluso no Prime' };
  const channel = message.match(/(?:assinaturas?|canal)(?: de)? (.+)$/i)?.[1];
  return { tone: 'canal', label: channel ? `Sua assinatura ${channel}` : message };
}

/** Os dados do cartão ficam no React; o atributo do HTML só diz se dá para ver, não por quê. */
function cardCues(node: Element) {
  const key = Object.keys(node).find((k) => k.startsWith('__reactFiber'));
  let fiber = key && (node as any)[key];
  for (let i = 0; fiber && i < 12; i++, fiber = fiber.return) {
    const cues = fiber.memoizedProps?.card?.entitlementCues ?? fiber.memoizedProps?.entity?.entitlementCues;
    if (cues) return cues;
  }
}

function paintAccess() {
  for (const node of document.querySelectorAll<HTMLElement>('[data-testid="card"], [data-testid="super-carousel-card"]')) {
    const cues = cardCues(node), got = access(cues?.entitlementType, cues?.focusMessage?.message);
    if (node.dataset.wfSelo === got?.label) continue;
    if (got) Object.assign(node.dataset, { wfSelo: got.label, wfTom: got.tone });
    else { delete node.dataset.wfSelo; delete node.dataset.wfTom; }
  }
  // Destaque da home e página do título: a frase já existe, só ganha a cor.
  for (const node of document.querySelectorAll<HTMLElement>('[data-testid="entitlement-message"]')) {
    const box = node.parentElement!, out = !!box.querySelector('[data-testid="entitlement-icon"] [data-testid*="offer" i]') || /assinar|alug|compr|teste/i.test(node.textContent ?? '');
    const got = access(out ? 'Unentitled' : 'Entitled', node.textContent?.trim());
    if (got && node.dataset.wfTom !== got.tone) node.dataset.wfTom = got.tone;
  }
}

// ---- dados do site ----
/** Cada página traz os próprios dados em JSON dentro do HTML. */
async function pageData(path: string) {
  const res = await nativeFetch(path);
  const text = res.ok && new DOMParser().parseFromString(await res.text(), 'text/html').getElementById('dv-web-page-hydration-data')?.textContent;
  if (!text) throw new Error(`${res.status} em ${path.split('?')[0]}`);
  return JSON.parse(text).init.preparations.body;
}
function entities(data: unknown): any[] {
  const all: any[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.entitlementCues && node.titleID) all.push(node);
    else for (const child of Object.values(node)) walk(child);
  };
  walk(data);
  return all;
}

const WIDTH = Math.min(1080, Math.ceil(360 * Math.max(1, devicePixelRatio)));
/** Pede a largura do cartão: `hash.jpg` ou `hash._edições_.jpg` viram `…_SX360_FMwebp_.jpg`. */
const image = (url = '') => url.replace(/(_?)\.(jpg|png)$/, (_, edited, ext) => `${edited ? '' : '.'}_SX${WIDTH}_FMwebp_.${ext}`);

// ---- home ----
const atHome = () => /^\/(?:region\/\w+\/)?(?:storefront\/?|storefront\/home\/?|gp\/video\/storefront\/?)?$/.test(location.pathname);
const rowsBox = () => document.querySelector('[data-testid="landingpage"] [data-testid="standard-carousel"]')?.parentElement;
// O site abriria um cartão grande com trailer por cima dos vizinhos. Sem o evento, ele nem baixa o trailer; o clique segue normal.
for (const type of ['mouseover', 'pointerover', 'mousemove', 'pointermove'])
  addEventListener(type, (e) => { if ((e.target as Element).closest?.('article[data-testid="card"]')) e.stopImmediatePropagation(); }, true);

function home() {
  document.documentElement.classList.toggle('pv-home', atHome());
  const box = atHome() && rowsBox();
  if (!box) return;
  for (const row of box.querySelectorAll<HTMLElement>(':scope > [data-testid$="carousel"]:not(.pv-visto)')) {
    row.classList.add('pv-visto');
    row.classList.toggle('pv-meu', /^(?:Continuar? assistindo|Minha lista)/i.test(row.querySelector('h2')?.textContent?.trim() ?? ''));
  }
  const title = [...box.querySelectorAll<HTMLElement>('.pv-visto h2')].find((h) => h.offsetWidth);
  // A margem da página muda com a largura da janela.
  if (title) box.style.setProperty('--wf-lado-lido', `${title.getBoundingClientRect().left - box.getBoundingClientRect().left}px`);
  const card = title?.closest('.pv-visto')?.querySelector<HTMLElement>('article');
  if (card?.offsetWidth) box.style.setProperty('--wf-carta', `${card.offsetWidth}px`);
  box.classList.add('pv-caixa');
}
homeSteps.push(home);

let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    homeSteps.forEach((step) => step());
    paintAccess();
  });
}).observe(document, { childList: true, subtree: true });
addEventListener('resize', home);

// ---- player ----
const stage = () => document.querySelector<HTMLElement>('#dv-web-player .atvwebplayersdk-player-container > div');
// O vídeo é vizinho dos controles; o trailer da página tem outro.
const video = () => [...document.querySelectorAll<HTMLVideoElement>('#dv-web-player video')].findLast((v) => v.src) ?? null;
let current = '';
/** O título e o episódio só ficam na página com os controles à mostra. */
function playing() {
  if (!stage()) return (current = '');
  const show = document.querySelector('.atvwebplayersdk-title-text')?.textContent?.trim(), ep = document.querySelector('.atvwebplayersdk-episode-info')?.textContent?.trim();
  if (show) current = `${show}|${ep ?? ''}`;
  return current;
}

async function seasonOf(id: string): Promise<Season | undefined> {
  const number = id.split('|')[1]?.match(/^T\s?(\d+)\D+(\d+)/i);
  if (!number) return;
  const { atf, btf } = await pageData(location.pathname);
  const head: any = Object.values(atf.state.detail.headerDetail)[0], all: Record<string, any> = btf.state.detail.detail;
  // Quem passou para a temporada seguinte com o player aberto continua no endereço da anterior.
  if (Number(head?.seasonNumber) !== Number(number[1])) return;
  const eps = Object.entries(all).filter(([, e]) => e.titleType === 'episode' && e.episodeNumber).sort(([, a], [, b]) => a.episodeNumber - b.episodeNumber).map(([gti, e]) => ({
    id: gti, number: e.episodeNumber, show: head.parentTitle ?? id.split('|')[0], title: `${e.episodeNumber}. ${e.title}`, about: e.synopsis ?? '', image: image(e.images?.packshot), minutes: Math.round((e.duration ?? 0) / 60), href: `${btf.state.self[gti]?.link.split('?')[0]}?autoplay=1`,
  }));
  const at = eps.findIndex((e) => e.number === Number(number[2]));
  return at < 0 ? undefined : { at, eps };
}

const buttonNamed = (name: RegExp) => [...(stage()?.querySelectorAll<HTMLElement>('button') ?? [])].find((b) => name.test(b.ariaLabel || b.textContent || ''));
const site = (name: RegExp) => () => buttonNamed(name);
playerKit({
  id: playing, video, stage, info: seasonOf,
  shown: () => !!stage()?.querySelector('.atvwebplayersdk-title-text, [aria-label="Fechar reprodutor"]'),
  title: () => current.split('|'),
  busy: () => !!document.querySelector('#dv-web-player .xrayFullView, #dv-web-player div:is([aria-label="Configurações"], [aria-label="Legendas"], [aria-label="Áudio"], [aria-label^="Qualidade"], [aria-label^="Melhorar"])'),
  seek: (seconds) => site(seconds < 0 ? /^Retroceder/ : /^Avançar/)()?.click(),
  site: { next: site(/^Próximo episódio/), tracks: site(/^Configurações/), pip: site(/PIP/i), full: site(/tela cheia/i), xray: () => document.querySelector<HTMLElement>('#dv-web-player :is(.fs_xrayTabLinkItem, .xrayVodHideXrayButton)') },
  skips: { intro: site(/^Pular (?:a )?(?:abertura|introdução|intro)/i), recap: site(/^Pular (?:o )?(?:recap|resumo)/i) },
});

// Episódio escolhido na lista: o site às vezes perde o `autoplay` ao recarregar a página, e aí o play sai daqui.
const PLAY_KEY = 'wf-toca';
// O site tira o parâmetro da URL cedo; o endereço com que a página abriu fica no registro da navegação.
if (/[?&]autoplay=1/.test(performance.getEntriesByType('navigation')[0]?.name ?? '')) sessionStorage.setItem(PLAY_KEY, String(Date.now()));
if (Date.now() - Number(sessionStorage.getItem(PLAY_KEY)) < 20_000) {
  let seen = 0;
  const wait = setInterval(() => {
    // O vídeo já existe antes do play, pré-carregado e parado.
    const started = !!video()?.currentTime;
    const button = document.querySelector<HTMLElement>('[data-testid="dp-atf-play-button"]');
    if (button) seen++;
    if (!started && seen < 4 && performance.now() < 20_000) return;
    clearInterval(wait);
    sessionStorage.removeItem(PLAY_KEY);
    if (!started) button?.click();
  }, 500);
}
