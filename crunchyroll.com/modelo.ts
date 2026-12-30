// Boost da Crunchyroll: legenda completa no áudio dublado e fileira do Watchfolio na home.

// Capas e "quero ver" vêm do Watchfolio. A última resposta fica guardada, então as capas aparecem na hora
// e continuam se ele não responder. A chave só abre esta rota; instalar.py a põe aqui, do arquivo `chave`.
const WATCHFOLIO = 'https://usewatchfolio.com/api/boost/crunchyroll';
const KEY = '__CHAVE__';
const netFetch = window.fetch;
const ask = async (body: object) => {
  const res = await netFetch.call(window, WATCHFOLIO, { method: 'POST', credentials: 'omit', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Watchfolio ${res.status}`);
  return res.text();
};
type Fresh = { id: number; title: string; year: number; poster: string | null; want: boolean };
type Library = { ver: string[]; capas: Record<string, string>; novos: Fresh[] };
const STORE = 'cr-watchfolio';
let raw = localStorage.getItem(STORE) ?? '';
const library = (): Library => (raw ? JSON.parse(raw) : { ver: [], capas: {}, novos: [] });

const covers = (styleId: string, pairs: [string, string][]) => {
  document.getElementById(styleId)?.remove();
  // Id e arquivo entram num CSS: só passa o que tem cara de id e de arquivo.
  document.head.append(Object.assign(document.createElement('style'), { id: styleId, textContent: pairs
    .filter(([id, file]) => /^G[0-9A-Z]+$/.test(id) && /^[\w-]+\.\w+$/.test(file))
    .map(([id, file]) => `a[href*="/series/${id}/"] img[src*="2x3"], #cr-wf a[href*="/series/${id}/"] img { content: url("https://image.tmdb.org/t/p/w500/${file}") !important; }`).join('\n') }));
};

async function sync() {
  try {
    const text = await ask({ acao: 'biblioteca' });
    const next: Library = JSON.parse(text);
    if (text === raw || !next.ver || !next.capas || !next.novos) return;
    raw = text;
    localStorage.setItem(STORE, raw);
    covers('cr-capas', Object.entries(next.capas));
  } catch (err) {
    console.warn('[boost] Watchfolio', err);
  }
}
covers('cr-capas', Object.entries(library().capas));
sync();
setInterval(sync, 5 * 60_000);

const nativeFetch = window.fetch;
let token = '';
// O site guarda o id do perfil no nome da chave; com mais de um, espera o tráfego dizer qual é.
const profiles = Object.keys(localStorage).flatMap((k) => k.match(/^PERSISTED_REDUX_STATE_([0-9a-f-]{36})$/)?.[1] ?? []);
let account = profiles.length === 1 ? profiles[0] : '';
const keep = (value: string | null) => {
  if (value && /^Bearer /.test(value)) token = value;
};

const setHeader = XMLHttpRequest.prototype.setRequestHeader;
XMLHttpRequest.prototype.setRequestHeader = function (key: string, value: string) {
  if (/^authorization$/i.test(key)) keep(value);
  return setHeader.call(this, key, value);
};

const api = async (path: string, init: RequestInit = {}) => {
  const res = await nativeFetch(path, { ...init, headers: { authorization: token } });
  if (!res.ok) throw new Error(`${res.status} em ${path.split('?')[0]}`);
  return res.status === 204 ? undefined : res.json();
};

// ---- legenda no dublado ----
// O player web não lê o arquivo de legenda: cada opção do menu é um vídeo com ela já queimada
// (hardSubs), e o do dublado só tem as placas. As falas vêm da versão original e são desenhadas aqui.
// shortcut: supõe o mesmo corte de vídeo nas duas versões, ajustar o tempo se alguma série divergir.
const LOCALE = 'pt-BR';
const PLAY = /\/playback\/(v\d+)\/([A-Z0-9]+)\/([^?]*\/play)/;

type Cue = { start: number; end: number; text: string; top: boolean };

function parseAss(ass: string): Cue[] {
  const seconds = (t: string) => t.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);
  return ass.split(/\r?\n/).filter((l) => l.startsWith('Dialogue:')).flatMap((line) => {
    const [, start, end, style, , , , , , ...rest] = line.slice(9).split(',');
    const raw = rest.join(',');
    // Placas já estão no vídeo dublado.
    if (/sign/i.test(style) || /\\(pos|move|p[1-9])/.test(raw)) return [];
    const text = raw.replace(/\{[^}]*\}/g, '').replace(/\\N/g, '\n').replace(/\\[nh]/g, ' ').trim();
    return text ? [{ start: seconds(start), end: seconds(end), text, top: /top/i.test(style) || /\\an[789]/.test(raw) }] : [];
  });
}

async function loadCues(version: string, guid: string, rest: string): Promise<Cue[]> {
  const source = await api(`/playback/${version}/${guid}/${rest}`);
  try {
    const url = source.subtitles?.[LOCALE]?.url;
    return url ? parseAss(await (await nativeFetch(url)).text()) : [];
  } finally {
    // Solta a sessão extra, para não contar como outra tela em uso.
    if (source.token) await api(`/playback/v1/token/${guid}/${source.token}`, { method: 'DELETE' }).catch(console.warn);
  }
}

/** Falas de cada vídeo que o player pode abrir; vazio quando a opção não pede legenda. */
const cuesByVideo = new Map<string, Promise<Cue[]>>();
/** Qual episódio (id da versão, dublada ou não) cada vídeo é, para pedir os trechos de pular. */
const guidByVideo = new Map<string, string>();
let cues: Cue[] = [];
let opened = '';

const openRequest = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
  account = String(url).match(/\/content\/v2\/(?:discover\/)?([0-9a-f]{8}-[0-9a-f-]{27})\//)?.[1] ?? account;
  const video = [...cuesByVideo.keys()].find((u) => String(url).startsWith(u));
  if (video && video !== opened) {
    opened = video;
    cues = [];
    cuesByVideo.get(video)!.then((list) => opened === video && (cues = list), (err) => console.warn('[boost] legenda', err));
    skips = [];
    loadSkips(guidByVideo.get(video)!).then((list) => opened === video && (skips = list), (err) => console.warn('[boost] pular', err));
  }
  return (openRequest as any).call(this, method, url, ...rest);
} as typeof openRequest;

window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request?.url ?? String(input), location.href);
  if (url.hostname.endsWith('crunchyroll.com')) keep(new Headers(init?.headers ?? request?.headers).get('authorization'));
  const res = await nativeFetch.call(window, input, init);
  const match = url.pathname.match(PLAY);
  if (!res.ok || !match) return res;
  try {
    const play = await res.clone().json();
    const original = play.versions?.find((v: any) => v.original);
    const none = Promise.resolve<Cue[]>([]);
    for (const u of [play.url, ...Object.values<any>(play.hardSubs ?? {}).map((h) => h.url)]) if (u) { cuesByVideo.set(u, none); guidByVideo.set(u, match[2]); }
    const wanted = play.hardSubs?.[LOCALE]?.url;
    if (wanted && original && original.audio_locale !== play.audioLocale) cuesByVideo.set(wanted, loadCues(match[1], original.guid, match[3]));
  } catch (err) {
    console.warn('[boost] legenda', err);
  }
  return res;
};

// A margem conta a partir da imagem 16:9, não da caixa do player, que pode ter faixa preta em cima e embaixo.
// Medidas do estilo Default da legenda oficial (tela de 360 de altura). Fica aqui porque vai também para a janela flutuante.
const LEG_CSS = `
#cr-leg { position: absolute; inset: 0; container-type: size; pointer-events: none; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
#cr-leg p { margin: 0; padding: 0 6%; white-space: pre-line; text-align: center; color: #fff; font-family: "Trebuchet MS", Arial, sans-serif; font-weight: 700; font-size: 5.3cqh; line-height: 6.1cqh; paint-order: stroke fill; -webkit-text-stroke: 1.1cqh #000; text-shadow: 0.3cqh 0.3cqh 0 #000; }
#cr-leg p:last-child { margin-bottom: calc(max(0px, (100cqh - 56.25cqw) / 2) + 4.2cqh); }
#cr-leg p.topo { order: -1; margin: calc(max(0px, (100cqh - 56.25cqw) / 2) + 4.2cqh) 0 auto; }
`;
const inPage = () => document.querySelector<HTMLVideoElement>('.bitmovinplayer-container video');
let pip: { win: Window; video: HTMLVideoElement } | undefined;

setInterval(() => {
  const fresh = inPage();
  // Trocou de episódio com a janela aberta: o player novo toma o lugar do antigo.
  if (pip && fresh?.src && fresh !== pip.video) intoPip(pip.win, fresh);
  const video = pip?.video ?? fresh;
  if (!video?.parentElement) return;
  let box = video.parentElement.querySelector<HTMLElement>('#cr-leg');
  if (!box) {
    if (!cues.length) return;
    video.parentElement.append((box = el('div', { id: 'cr-leg' })));
  }
  if (!document.getElementById('cr-leg-css')) document.head.append(el('style', { id: 'cr-leg-css', textContent: LEG_CSS }));
  const now = cues.filter((c) => c.start <= video.currentTime && video.currentTime < c.end);
  const key = now.map((c) => c.start + c.text).join('|');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(...now.map((c) => el('p', { textContent: c.text, className: c.top ? 'topo' : '' })));
}, 100);

// ---- pular abertura, encerramento e recap ----
type Skip = { kind: 'intro' | 'credits' | 'recap'; start: number; end: number; done?: boolean };
const SKIPS = ['intro', 'credits', 'recap'] as const;
let skips: Skip[] = [];

/** Os trechos que a própria Crunchyroll marca; episódio sem marcação responde 403. */
async function loadSkips(guid: string): Promise<Skip[]> {
  const res = await nativeFetch(`https://static.crunchyroll.com/skip-events/production/${guid}.json`);
  return res.ok ? readSkips(await res.json()) : [];
}

function readSkips(events: any): Skip[] {
  return SKIPS.flatMap((kind) => {
    const start = Number(events[kind]?.start ?? NaN), end = Number(events[kind]?.end ?? NaN);
    return end > start ? [{ kind, start, end }] : [];
  });
}

/** O trecho ligado em que o vídeo está. Cada um pula uma vez: quem volta para ver a abertura, vê. */
function dueSkip(list: Skip[], at: number, on: (kind: Skip['kind']) => boolean) {
  return list.find((s) => !s.done && on(s.kind) && s.start <= at && at < s.end - 1);
}

setInterval(() => {
  const video = pip?.video ?? inPage();
  if (!video || video.paused || video.seeking || !video.duration) return;
  const skip = dueSkip(skips, video.currentTime, (kind) => flag(`cr-pula-${kind}`));
  if (!skip) return;
  skip.done = true;
  // Encerramento que vai até o fim: deixa o vídeo terminar sozinho, que é o que chama o próximo episódio.
  video.currentTime = Math.min(skip.end, video.duration - 0.5);
}, 250);

/** Enter e espaço valem como clique, sem chegar aos atalhos do player. */
function pressable(row: HTMLElement) {
  row.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    row.click();
  };
}

// As opções entram no menu de configurações do player, embaixo da reprodução automática, com as classes dela.
setInterval(() => {
  const auto = document.querySelector<HTMLElement>('.player-container [role="menu"] [role="menuitemcheckbox"]:not(.cr-pula)');
  if (!auto || auto.parentElement!.querySelector('.cr-pula')) return;
  auto.after(...SKIPS.map((kind) => {
    const key = `cr-pula-${kind}`, name = T.skip[kind];
    const row = el('div', { className: `${auto.className} cr-pula`, tabIndex: 0 },
      el('span', { className: auto.querySelector('span')?.className ?? '', textContent: name }), el('i', {}));
    row.setAttribute('role', 'menuitemcheckbox');
    row.setAttribute('aria-label', name);
    row.ariaChecked = String(flag(key));
    row.onclick = () => { flip(key); row.ariaChecked = String(flag(key)); };
    pressable(row);
    return row;
  }));
}, 200);

// ---- velocidade acima de 1x ----
// O menu do site vai só até 1x. As rápidas (16 é o teto do Chrome) entram embaixo e valem até recarregar a página.
const RATES = [1.25, 1.5, 2, 3, 4, 8, 16];
let speed = 0;

setInterval(() => {
  const video = pip?.video ?? inPage();
  const label = document.querySelector<HTMLElement>('[data-testid="playback-speed-button"]');
  // A taxa volta para 1 logo depois de escolhida, até a do menu do site, e ao trocar de episódio.
  if (speed && video && video.playbackRate !== speed) video.playbackRate = speed;
  const text = label && document.createTreeWalker(label, NodeFilter.SHOW_TEXT).nextNode() as Text | null;
  if (speed && text && text.data !== `${speed}x`) text.data = `${speed}x`;

  const site = [...document.querySelectorAll<HTMLElement>('.player-container [role="menuitemradio"]:not(.cr-vel)')].filter((r) => /^[\d.]+x$/.test(r.ariaLabel ?? ''));
  const last = site.at(-1), menu = last?.parentElement;
  if (!last || !menu || menu.querySelector('.cr-vel')) return;
  let chosen = site.find((r) => r.ariaChecked === 'true')?.ariaLabel;
  const paint = () => {
    menu.classList.toggle('cr-rapido', speed > 1);
    for (const row of menu.querySelectorAll<HTMLElement>('.cr-vel')) row.ariaChecked = String(row.ariaLabel === `${speed}x`);
    for (const row of site) row.ariaChecked = String(speed <= 1 && row.ariaLabel === chosen);
  };
  for (const row of site) row.addEventListener('click', () => {
    chosen = row.ariaLabel;
    // Para o site a velocidade nunca passou de 1x: escolher 1x de novo não mudaria nada.
    const rate = parseFloat(row.ariaLabel!);
    speed = rate === 1 ? 0 : rate;
    const now = pip?.video ?? inPage();
    if (now) now.playbackRate = rate;
    if (text) text.data = row.ariaLabel!;
    paint();
  });
  const model = site.find((r) => r.ariaLabel !== chosen) ?? last;
  last.after(...RATES.map((rate) => {
    const row = el('div', { className: `${model.className} cr-vel`, tabIndex: 0 },
      el('span', { className: model.querySelector('span')?.className ?? '', textContent: `${rate}x` }), el('i', {}));
    row.setAttribute('role', 'menuitemradio');
    row.ariaLabel = `${rate}x`;
    row.onclick = () => {
      speed = rate;
      paint();
    };
    pressable(row);
    return row;
  }));
  paint();
}, 200);

// ---- janela flutuante ao sair da aba ----
// O player proíbe o PiP comum (disablePictureInPicture), e nele a legenda desenhada ficaria para trás.
// Esta janela aceita HTML: o vídeo vai para lá e a legenda é desenhada em cima dele.
function move(video: HTMLVideoElement, place: () => void) {
  const playing = !video.paused;
  place();
  // Trocar de documento pausa o vídeo.
  if (playing) video.play().catch(() => {});
}

function intoPip(win: Window, video: HTMLVideoElement) {
  const home = video.parentElement!;
  const mark = document.createComment('cr-pip');
  const old = pip?.video;
  pip = { win, video };
  move(video, () => {
    video.replaceWith(mark);
    win.document.querySelector('main')!.replaceChildren(video);
  });
  if (old) old.pause();
  win.addEventListener('pagehide', () => {
    if (pip?.video !== video) return;
    pip = undefined;
    // Se a página do episódio já saiu, não há para onde voltar.
    if (home.isConnected) move(video, () => mark.replaceWith(video));
    else video.pause();
    // Fechou no X, sem voltar para a aba: não deixa o som tocando escondido.
    setTimeout(() => document.hidden && !pip && video.pause(), 700);
  });
}

try {
  navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, async () => {
    const video = inPage();
    if (!video || video.paused || pip) return;
    // Sem legenda desenhada (ela já vem no vídeo), o PiP comum serve, e não tem barra de título.
    if (!cues.length) {
      video.disablePictureInPicture = false;
      await video.requestPictureInPicture();
      return;
    }
    // A barra e a moldura são do navegador: o servidor.py as recorta pelo Windows, e por isso também arrasta e redimensiona.
    const win: Window = await (window as any).documentPictureInPicture.requestWindow({ width: 480, height: 270, disallowReturnToOpener: true });
    const toggle = () => (pip!.video.paused ? pip!.video.play() : pip!.video.pause());
    const button = (label: string, name: string, path: string, onclick: () => void) => {
      const b = el('button', { type: 'button', className: name, title: label, onclick });
      b.setAttribute('aria-label', label);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
      return b;
    };
    const shell = (acao: string) => nativeFetch('http://127.0.0.1:7461/janela', { method: 'POST', body: JSON.stringify({ acao, l: Math.round(win.innerWidth * win.devicePixelRatio), a: Math.round(win.innerHeight * win.devicePixelRatio) }) }).catch((err) => console.warn('[boost] janela', err));
    shell('limpa');
    win.document.head.append(el('style', { textContent: `
      body { margin: 0; background: #000; overflow: hidden; }
      main, video { position: absolute; inset: 0; width: 100%; height: 100%; }
      video { object-fit: contain; }
      nav { position: absolute; inset: 0; opacity: 0; transition: opacity .15s; background: linear-gradient(#0009, #0000 35%); }
      .mexeu nav, nav:has(:focus-visible) { opacity: 1; }
      button { position: absolute; top: 8px; width: 36px; height: 36px; padding: 6px; border: 0; border-radius: 50%; background: #0008; cursor: pointer; }
      button:hover { background: #ff640a; }
      button:focus-visible { outline: 2px solid #fff; }
      svg { display: block; fill: #fff; }
      .aba { left: 8px; } .fecha { right: 8px; }
      .canto { position: absolute; right: 0; bottom: 0; width: 24px; height: 24px; cursor: nwse-resize; background: linear-gradient(135deg, #0000 60%, #fffa 60% 68%, #0000 68% 78%, #fffa 78% 86%, #0000 86%); }
      .pausa { inset: 0; margin: auto; width: 56px; height: 56px; padding: 12px; }
      ${LEG_CSS}` }));
    win.document.body.append(el('main'), el('nav', {},
      button(T.back, 'aba', 'M19 19H5V5h7V3H3v18h18v-9h-2v7zM14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3h-7z', () => { window.focus(); win.close(); }),
      button(T.pause, 'pausa', 'M6 5h4v14H6zM14 5h4v14h-4z', toggle),
      button(T.close, 'fecha', 'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z', () => { pip!.video.pause(); win.close(); }),
      el('div', { className: 'canto', onpointerdown: () => shell('estica') })));
    // Sem :hover nem :focus-within: o Windows arrasta e estica a janela sem avisar que o mouse saiu, e o clique deixa o foco no botão.
    let some = 0;
    const esconde = () => win.document.body.classList.remove('mexeu');
    const mostra = () => {
      win.document.body.classList.add('mexeu');
      win.clearTimeout(some);
      some = win.setTimeout(esconde, 2500);
    };
    // O Chromium também manda movimentos parados, por conta própria.
    win.addEventListener('pointermove', (e) => (e.movementX || e.movementY) && mostra());
    win.addEventListener('pointerdown', mostra);
    win.document.documentElement.addEventListener('pointerleave', esconde);
    // Só arrasta depois de mexer um pouco, para o clique continuar clique.
    let from: PointerEvent | undefined;
    win.addEventListener('pointerdown', (e) => (from = (e.target as Element).closest('button, .canto') ? undefined : e));
    win.addEventListener('pointerup', () => (from = undefined));
    win.addEventListener('pointermove', (e) => {
      if (!from || Math.hypot(e.screenX - from.screenX, e.screenY - from.screenY) < 4) return;
      from = undefined;
      shell('arrasta');
    });
    intoPip(win, video);
    win.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') pip!.video.currentTime -= 10;
      else if (e.key === 'ArrowRight') pip!.video.currentTime += 10;
      else if (e.key === ' ' && (e.target as Element).tagName !== 'BUTTON') toggle();
    });
    const icon = win.document.querySelector('.pausa path')!;
    win.setInterval(() => icon.setAttribute('d', pip?.video.paused ? 'M8 5v14l11-7z' : 'M6 5h4v14H6zM14 5h4v14h-4z'), 200);
  });
} catch {
  // Navegador sem esta ação: segue sem janela flutuante.
}

// ---- fileira do Watchfolio ----
type Serie = { id: string; title: string; slug: string; eps: number; dub: boolean; img: string };
let series: Promise<Serie[]> | undefined;


// Título que entrou no Watchfolio e ainda não está em pares.txt: procura na Crunchyroll pelo nome.
const plain = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const samePick = (fresh: Fresh, found: { id: string; title: string; year: number }[]) =>
  found.find((f) => plain(f.title) === plain(fresh.title) && Math.abs(f.year - fresh.year) <= 1)?.id ?? '';

async function findFresh(fresh: Fresh) {
  const key = `cr-par:${fresh.title}:${fresh.year}`;
  const [id, at] = (localStorage.getItem(key) ?? '').split('|');
  if (id || Date.now() - Number(at ?? 0) < 7 * 864e5) return id;
  const pages = await Promise.all(['en-US', 'pt-BR'].map((locale) => api(`/content/v2/discover/search?q=${encodeURIComponent(fresh.title)}&n=10&type=series&locale=${locale}`)));
  const found = pages.flatMap((p) => p.data).flatMap((d: any) => d.items ?? []).map((i: any) => ({ id: i.id, title: i.title, year: i.series_metadata?.series_launch_year ?? 0 }));
  const pick = samePick(fresh, found);
  localStorage.setItem(key, `${pick}|${Date.now()}`);
  return pick;
}

async function freshIds(list: Fresh[]) {
  const pairs = await Promise.all(list.map(async (f) => ({ ...f, id: await findFresh(f).catch(() => '') })));
  const hits = pairs.filter((p) => p.id);
  covers('cr-capas-novas', hits.flatMap((p): [string, string][] => (p.poster ? [[p.id, p.poster]] : [])));
  return hits.filter((p) => p.want).map((p) => p.id);
}

async function load(): Promise<Serie[]> {
  const { ver, novos } = library();
  const ids = [...new Set([...ver, ...await freshIds(novos)])];
  const parts = [];
  for (let i = 0; i < ids.length; i += 50) parts.push(api(`/content/v2/cms/objects/${ids.slice(i, i + 50).join(',')}?locale=${PT ? 'pt-BR' : 'en-US'}`));
  return (await Promise.all(parts))
    .flatMap((p) => p.data)
    .map((s) => ({
      id: s.id,
      title: s.title,
      slug: s.slug_title,
      eps: s.series_metadata?.episode_count ?? 0,
      dub: !!s.series_metadata?.audio_locales?.includes('pt-BR'),
      img: s.images?.poster_tall?.[0]?.find((x: any) => x.width >= 300)?.source ?? '',
    }))
    .filter((s) => s.eps > 0);
}

// Em /pt-br/... todo link leva o idioma junto; sem ele, o site volta para o inglês.
const BASE = location.pathname.match(/^\/[a-z]{2}(?:-[a-z0-9]{2,3})?(?=\/|$)/)?.[0] ?? '';
// O idioma da página manda; sem ele no endereço, vale o do navegador.
const PT = (BASE.slice(1) || navigator.language).startsWith('pt');
const T = PT
  ? { dub: 'Para você ver, dublados', sub: 'Para você ver, legendados', short: 'Mais curtos primeiro', long: 'Mais longos primeiro', all: 'Mostrar todas as fileiras', less: 'Mostrar só as minhas', prev: 'Anteriores', next: 'Próximos', skip: { intro: 'Pular abertura', credits: 'Pular encerramento', recap: 'Pular recap' }, isDub: 'Dublado', added: 'Tirar da watchlist', noMatch: 'Não achei este título no Watchfolio', noAccess: 'O Watchfolio ainda não liberou esta ação para a sua conta', saiu: 'Saiu do quero ver', nao_estava: 'Não estava no quero ver', nao_mexi: 'Não mexi: você já começou ou viu', failed: 'O Watchfolio não respondeu. Tente de novo.', nextEp: 'Próximo episódio', playing: 'Assistindo agora', remain: (n: number) => (n ? `${n === 1 ? 'falta' : 'faltam'} ${n} nesta temporada` : 'último da temporada'), watching: 'Você está assistindo', back: 'Voltar para a aba', pause: 'Pausar ou continuar', close: 'Fechar', now: 'Continue assistindo', then: 'O próximo para você', resume: 'Continuar', start: 'Assistir', left: (m: number) => `faltam ${m} min`, isSub: 'Legendado', shows: (n: number) => `${n} para ver`, eps: (n: number) => `${n} ${n === 1 ? 'episódio' : 'episódios'}` }
  : { dub: 'Up Next for You, Dubbed', sub: 'Up Next for You, Subtitled', short: 'Shortest first', long: 'Longest first', all: 'Show all rows', less: 'Show only mine', prev: 'Previous', next: 'Next', skip: { intro: 'Skip Intro', credits: 'Skip Credits', recap: 'Skip Recap' }, isDub: 'Dubbed', added: 'Remove from Watchlist', noMatch: 'This title wasn’t found on Watchfolio', noAccess: 'Watchfolio hasn’t allowed this for your account yet', saiu: 'Removed from your list', nao_estava: 'It wasn’t on your list', nao_mexi: 'Left as it is: you already started or watched it', failed: 'Watchfolio didn’t answer. Try again.', nextEp: 'Next episode', playing: 'Now playing', remain: (n: number) => (n ? `${n} left this season` : 'last of the season'), watching: 'You’re watching', back: 'Back to tab', pause: 'Pause or play', close: 'Close', now: 'Continue watching', then: 'Up next for you', resume: 'Continue Watching', start: 'Start Watching', left: (m: number) => `${m}m left`, isSub: 'Subtitled', shows: (n: number) => `${n} to watch`, eps: (n: number) => `${n} ${n === 1 ? 'episode' : 'episodes'}` };

const flag = (key: string) => localStorage.getItem(key) === '1';
const flip = (key: string) => localStorage.setItem(key, flag(key) ? '0' : '1');
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

function arrow(label: string, side: 'esq' | 'dir', list: HTMLElement) {
  const button = el('button', { type: 'button', className: `cr-seta ${side}`, onclick: () => list.scrollBy({ left: (side === 'esq' ? -1 : 1) * list.clientWidth * 0.9, behavior: 'smooth' }) });
  button.setAttribute('aria-label', label);
  button.innerHTML = '<svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="M1.5 1.5 10 10l-8.5 8.5" fill="none" stroke="currentColor" stroke-width="3"/></svg>';
  return button;
}

function mark(id: string) {
  const button = el('button', { type: 'button', className: 'cr-marca', title: T.added, innerHTML: MARCA, onclick: () => ((button.disabled = true), want(id, false).finally(() => (button.disabled = false))) });
  button.setAttribute('aria-label', T.added);
  return button;
}

function row(title: string, list: Serie[], box: HTMLElement, all: Serie[]) {
  const key = 'cr-longos';
  const way = flag(key) ? -1 : 1;
  const shown = [...list].sort((a, b) => way * (a.eps - b.eps) || a.title.localeCompare(b.title));
  const cards = el('ul', {}, ...shown.map((s) =>
    el('li', { className: 'cr-item' }, el('a', { href: `${BASE}/series/${s.id}/${s.slug}` },
      el('span', { className: 'cr-capa' }, el('img', { src: s.img, alt: '', loading: 'lazy' })),
      el('b', { textContent: s.title }),
      el('span', { className: 'cr-meta', textContent: `${T.eps(s.eps)} · ${s.dub ? T.isDub : T.isSub}` })), mark(s.id))));
  const prev = arrow(T.prev, 'esq', cards);
  const next = arrow(T.next, 'dir', cards);
  const edges = () => {
    prev.hidden = cards.scrollLeft < 8;
    next.hidden = cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 8;
  };
  cards.addEventListener('scroll', edges, { passive: true });
  prev.hidden = true;
  return el('section', {},
    el('header', {},
      el('h2', { textContent: title }),
      el('button', { type: 'button', textContent: flag(key) ? T.short : T.long, onclick: (e) => {
        const index = [...box.children].indexOf((e.currentTarget as Element).closest('section')!);
        flip(key);
        render(box, all);
        box.children[index]?.querySelector<HTMLElement>('header button')?.focus({ preventScroll: true });
      } })),
    el('p', { textContent: T.shows(shown.length) }),
    el('div', { className: 'cr-trilho' }, cards, prev, next));
}

function render(box: HTMLElement, list: Serie[]) {
  const dub = list.filter((s) => s.dub);
  const sub = list.filter((s) => !s.dub);
  box.replaceChildren(...(dub.length ? [row(T.dub, dub, box, list)] : []), ...(sub.length ? [row(T.sub, sub, box, list)] : []));
}

function allRows() {
  const sync = () => {
    document.documentElement.classList.toggle('cr-tudo', flag('cr-tudo'));
    button.textContent = flag('cr-tudo') ? T.less : T.all;
  };
  const button = el('button', { type: 'button', onclick: () => (flip('cr-tudo'), sync()) });
  sync();
  return el('div', { id: 'cr-mais' }, button);
}

// ---- banner ----
// Cópia do banner nativo (mesmas classes, então mesmo visual), com o que você está vendo e o próximo da fila.
type Slide = { series: any; label: string; meta: string; cta: string; href: string; watched?: number; left?: string };

// ---- ordem das temporadas ----
// O site mistura filmes, OVAs e versões repetidas entre as temporadas, e a contagem dele pula com elas (a 3ª de Jujutsu
// Kaisen vem como 5). Aqui elas contam em sequência, como no Watchfolio, e o resto vai para o fim.
type Season = { at: number; main: boolean; n: number; top: string; sub: string };
const SEASON = PT ? 'Temporada' : 'Season', PART = PT ? 'Parte' : 'Part';
const KIND = PT ? { film: 'Filme', ova: 'OVA', copy: 'Outra versão', other: 'Especial' } : { film: 'Movie', ova: 'OVA', copy: 'Other version', other: 'Special' };

function withoutName(text: string, names: string[]) {
  text = text.replace(/^\([^)]*\)\s*/, '');
  for (const name of names.flatMap((n) => [plain(n), plain(n.replace(/\s*\([^)]*\)\s*$/, ''))]).filter(Boolean)) {
    if (!plain(text).startsWith(name)) continue;
    let end = 1;
    while (end < text.length && plain(text.slice(0, end)) !== name) end++;
    return text.slice(end);
  }
  return text;
}
const trim = (text: string) => text.replace(/\s*\([^)]*(?:version|dub|sub)[^)]*\)/gi, '').replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N}!?)]+$/gu, '').replace(/^\(([^()]*)\)$/, '$1');

function arrange(list: { title: string; count: number }[], names: string[]): Season[] {
  let last = 0, episodes = 0;
  const starts = new Set<number>();
  const all = list.map(({ title, count }, at): Season => {
    const name = withoutName(title.replace(/^[ST]\d+:\s*/, ''), names);
    const range = title.match(/\((\d+)\s*-\s*(\d+|\w+)\)/);
    const part = name.match(/\bpart[e]?\s+(\d+)/i);
    const given = title.match(/(?:season|temporada)\s+(\d+)(?![\d.])|(\d+)\s*(?:ª|st|nd|rd|th)\s+(?:season|temporada)|\b[ST](\d+)\b/i);
    const film = /\b(?:movies?|films?|filmes?)\b/i.test(name), ova = /\b(?:ovas?|oads?)\b/i.test(name);
    const other = film || ova || /\b(?:specials?|especia(?:l|is)|compilation|extras?|re-?edited|recap|shorts|prelude)\b/i.test(name);
    // shortcut: temporada nova sem número no nome fica como especial até o 6º episódio, usar a data de estreia se incomodar.
    const label = trim(name.replace(/^\W*the movie:/i, '')) || title;
    const extra = !range && (other || (!given && !part && !!trim(name) && count <= 5));
    const start = range ? Number(range[1]) : part ? episodes + 1 : 0;
    const copy = !extra && !!start && starts.has(start);
    if (extra || copy) return { at, main: false, n: -1, top: label, sub: copy ? KIND.copy : ova ? (/^(?:ova|oad)/i.test(label) ? '' : KIND.ova) : film ? KIND.film : /^(?:special|especia|extras?$)/i.test(label) ? '' : KIND.other };
    starts.add(start);
    const span = range ? (/^\d+$/.test(range[2]) ? `${start}–${Number(range[2])}` : `${start}+`) : part ? `${start}–${episodes + count}` : '';
    episodes += count;
    const rest = name.replace(/\((\d+)\s*-\s*(\d+|\w+)\)/, '');
    if ((range || part) && !given && !/final season/i.test(name)) return { at, main: true, n: 0, top: part ? `${PART} ${part[1]}` : trim(rest.replace(/^\W*(?:edição especial|special edition)\s*(?:\(HD\))?\s*-/i, '')), sub: span };
    const number = Number(given?.[1] ?? given?.[2] ?? given?.[3] ?? 0);
    last = number > last || (part && number === last) ? number : last + 1;
    const arc = trim(withoutName(trim(rest.replace(/(?:season|temporada)\s+\d+|\d+\s*(?:ª|st|nd|rd|th)\s+(?:season|temporada)|\b[ST]\d+\b|\bpart[e]?\s+\d+/i, '').replace(/\bpart[e]?\s+\d+/i, '')), names));
    return { at, main: true, n: last, top: `${SEASON} ${last}${part ? ` · ${PART} ${part[1]}` : ''}`, sub: /^(?:[IVX]+|\d*)$/.test(arc) ? span : arc };
  });
  return [...all.filter((x) => x.main), ...all.filter((x) => !x.main)];
}

// Temporada da Crunchyroll → número arrumado: 0 conta os episódios direto (One Piece), -1 é especial.
// `first`: primeiro episódio de cada temporada, para a conta recomeçar nela (o 48 de Jujutsu Kaisen é o 1 da 3ª).
const NUMBERS = 'cr-temporadas2';
let numbers: Record<string, { at: number; list: Record<string, number | null>; opens: Record<number, string>; first: Record<number, number> }> = {};
try {
  numbers = JSON.parse(localStorage.getItem(NUMBERS) ?? '{}');
} catch (err) {
  console.warn('[boost] temporadas guardadas', err);
}
// Junta com o que as outras abas guardaram, em vez de apagar.
const keepNumbers = () => {
  numbers = { ...JSON.parse(localStorage.getItem(NUMBERS) ?? '{}'), ...numbers };
  localStorage.setItem(NUMBERS, JSON.stringify(numbers));
};
const asked = new Map<string, Promise<void>>();
const once = (key: string, work: () => Promise<void>) => {
  if (!asked.has(key)) asked.set(key, work().catch((err) => {
    asked.delete(key);
    console.warn('[boost] temporadas', err);
  }));
  return asked.get(key);
};
async function numbering(episodes: any[]) {
  await Promise.all(episodes.map(async (m) => {
    if (!m?.series_id) return;
    const id: string = m.series_id, old = numbers[id];
    if (old?.list[m.season_id] === undefined || Date.now() - old.at > 7 * 864e5) await once(id, async () => {
      const seasons = (await api(`/content/v2/cms/series/${id}/seasons?${LANG}`)).data;
      const list: Record<string, number | null> = {}, opens: Record<number, string> = {};
      for (const x of arrange(seasons.map((d: any) => ({ title: d.title, count: d.number_of_episodes ?? 0 })), [m.series_title ?? '', m.series_slug_title ?? ''])) {
        const d = seasons[x.at];
        opens[x.n] ??= d.id;
        for (const season of [d.id, ...(d.versions ?? []).map((v: any) => v.guid)]) list[season] = x.n;
      }
      numbers[id] = { at: Date.now(), list, opens, first: {} };
      keepNumbers();
    });
    const saved = numbers[id], n = saved?.list[m.season_id] ?? 0;
    // Temporada que o site não lista fica como null, para não ser perguntada de novo a cada visita.
    if (saved && saved.list[m.season_id] === undefined) {
      saved.list[m.season_id] = null;
      keepNumbers();
    }
    if (n > 1 && saved.first[n] === undefined) await once(`${id} ${n}`, async () => {
      const all = (await api(`/content/v2/cms/seasons/${saved.opens[n]}/episodes?${LANG}`)).data;
      // Resumo ("13.5") não abre temporada.
      saved.first[n] = all.find((e: any) => /^\d+$/.test(e.episode))?.episode_number ?? 1;
      keepNumbers();
    });
  }));
}

const code = (m: any) => {
  if (m?.episode_number == null) return m?.episode ?? '';
  const two = (n: unknown) => String(n).padStart(2, '0');
  const saved = numbers[m.series_id], known = saved?.list[m.season_id];
  const first = saved?.first[known ?? 0] ?? 1;
  const episode = first > 1 && m.episode_number >= first ? m.episode_number - first + 1 : m.episode_number;
  if (known === -1) return '';
  if (known === 0) return `E${two(m.episode_number)}`;
  const named = m.season_title?.match(/(?:season|temporada)\s+(\d+)|(\d+)\s*(?:ª|st|nd|rd|th)\s+(?:season|temporada)/i);
  return `S${two(known ?? named?.[1] ?? named?.[2] ?? m.season_number ?? 1)}E${two(episode)}`;
};

const LANG = `locale=${PT ? 'pt-BR' : 'en-US'}&preferred_audio_language=pt-BR&preferred_captionlanguage=pt-BR`;
const part = (root: ParentNode, name: string) => root.querySelector<HTMLElement>(`[class*="${name}--"]`)!;
const classOf = (node: Element, name: string) => [...node.classList].find((c) => c.includes(name))!;

// Série nunca aberta pode vir sem "próximo episódio" (204): aí vale o primeiro da primeira temporada, dublado se houver.
async function nextUp(id: string) {
  const next = (await api(`/content/v2/discover/up_next/${id}?${LANG}`))?.data?.[0]?.panel;
  if (next) return next;
  const key = `cr-primeiro:${LOCALE}:${id}`, kept = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (kept && Date.now() - kept.at < 7 * 864e5) return kept.panel;
  const season = (await api(`/content/v2/cms/series/${id}/seasons?${LANG}`)).data[0];
  const first = (await api(`/content/v2/cms/seasons/${season.id}/episodes?${LANG}`)).data[0];
  const dub = first.versions?.find((v: any) => v.audio_locale === LOCALE)?.guid;
  const { series_id, series_title, season_id, season_title, season_number, episode_number, episode } = first;
  const panel = { id: dub ?? first.id, slug_title: first.slug_title, episode_metadata: { series_id, series_title, season_id, season_title, season_number, episode_number, episode } };
  localStorage.setItem(key, JSON.stringify({ at: Date.now(), panel }));
  return panel;
}

async function slides(queue: Serie[]): Promise<Slide[]> {
  const history = (await api(`/content/v2/discover/${account}/history?n=12&${LANG}`)).data;
  const watching = new Map<string, any>();
  for (const h of history) {
    const id = h.panel?.episode_metadata?.series_id;
    if (id && !h.fully_watched && !watching.has(id)) watching.set(id, h);
  }
  const now = [...watching].slice(0, 3);
  const then = queue.filter((s) => s.dub && !watching.has(s.id)).sort((a, b) => a.eps - b.eps || a.title.localeCompare(b.title)).slice(0, 3);
  const ids = [...now.map(([id]) => id), ...then.map((s) => s.id)];
  const [found, ...firsts] = await Promise.all([
    api(`/content/v2/cms/objects/${ids.join(',')}?${LANG}`),
    ...then.map((s) => nextUp(s.id).catch(() => undefined)),
  ]);
  await numbering([...now.map(([, h]) => h.panel.episode_metadata), ...firsts.map((p) => p?.episode_metadata)]);
  const series = new Map<string, any>(found.data.map((d: any) => [d.id, d]));
  const genres = (d: any) => (d?.series_metadata?.tenant_categories ?? []).slice(0, 3).join(', ');
  return [
    ...now.map(([id, { panel, playhead }]) => {
      const m = panel.episode_metadata;
      const left = T.left(Math.max(1, Math.floor(m.duration_ms / 60000 - playhead / 60)));
      return { series: series.get(id), label: T.now, meta: genres(series.get(id)), cta: `${playhead ? T.resume : T.start} ${code(m)}`.trim(), ...(playhead && { watched: Math.min(100, playhead / m.duration_ms * 1e5), left }), href: `${BASE}/watch/${panel.id}/${panel.slug_title}` };
    }),
    ...then.map((s, i) => {
      const panel = firsts[i];
      return { series: series.get(s.id), label: T.then, meta: [T.eps(s.eps), T.isDub, genres(series.get(s.id))].filter(Boolean).join(' · '), cta: panel ? `${T.start} ${code(panel.episode_metadata)}`.trim() : T.start, href: BASE + (panel ? `/watch/${panel.id}/${panel.slug_title}` : `/series/${s.id}/${s.slug}`) };
    }),
  ].filter((s) => s.series?.images_localized?.ultra_wide && s.series.images_localized.ultra_logo);
}

const art = (url: string, width: number) => url.replace('{:param}', `fit=contain%2Cformat=auto%2Cquality=90%2Cwidth=${width}`);
const set = (url: string, ...widths: number[]) => widths.map((w) => `${art(url, w)} ${w}w`).join(', ');

function fillSlide(item: HTMLElement, s: Slide, index: number, total: number) {
  const { hero_background: clear, ultra_wide: wide, ultra_tall: tall, ultra_logo: logo } = s.series.images_localized;
  const page = `${BASE}/series/${s.series.id}/${s.series.slug_title}`;
  item.setAttribute('aria-label', `${index + 1} / ${total}`);
  // O primeiro <picture> é só a prévia borrada.
  const pictures = item.querySelectorAll('picture');
  if (pictures.length > 1) pictures[0].remove();
  const picture = pictures[pictures.length - 1];
  picture.querySelector('source')?.setAttribute('srcset', set((tall ?? wide).url, 420, 840, 1680));
  const image = picture.querySelector('img')!;
  // hero_background deixa os personagens à direita, fora do texto; ultra_wide põe no meio.
  const side = clear ?? wide;
  image.srcset = set(side.url, 960, 1920, 3840);
  image.src = art(side.url, 1920);
  image.classList.toggle('cr-arte', !!clear);
  const link = part(item, 'hero-card-layout__logo') as HTMLAnchorElement;
  link.href = page;
  const mark = link.querySelector('img')!;
  mark.alt = s.series.title;
  mark.srcset = set(logo.url, 320, 480, 600);
  mark.src = art(logo.url, 480);
  const label = part(item, 'hero-card-layout__header-label');
  label.textContent = s.label;
  label.classList.add('cr-rotulo');
  item.querySelector('h2')!.textContent = s.series.title;
  // Fica só a etiqueta de texto: classificação e idiomas copiados seriam os da série original.
  const tags = part(item, 'meta-tags');
  const text = tags.lastElementChild!;
  tags.replaceChildren(text);
  (text.querySelector('span') ?? text).textContent = s.meta;
  part(item, 'hero-content-card__description').textContent = s.series.description;
  if (s.left) {
    const bar = el('i', {}, el('i'));
    (bar.firstElementChild as HTMLElement).style.width = `${s.watched}%`;
    part(item, 'hero-content-card__description').after(el('div', { className: 'cr-progresso' }, bar, el('span', { textContent: s.left })));
  }
  const cta = item.querySelector<HTMLAnchorElement>('[data-t="up-next-btn"]')!;
  cta.href = s.href;
  cta.setAttribute('aria-label', `${s.cta}: ${s.series.title}`);
  const caption = cta.querySelector('span')!;
  caption.replaceChildren(caption.querySelector('svg')!, s.cta);
  item.querySelector('[data-t="watchlist-cta"]')?.parentElement!.remove();
}

function buildHero(native: HTMLElement, list: Slide[]) {
  const [first, second] = native.querySelectorAll('[class*="hero-carousel__item--"]');
  const active = classOf(first, '--is-active') ?? '';
  const off = classOf(second, '--is-hidden') ?? '';
  const root = native.cloneNode(true) as HTMLElement;
  const paused = 'cr-pausa';
  root.className = [...root.classList].filter((c) => !c.includes('--is-paused')).join(' ');
  const cards = part(root, 'hero-carousel__cards');
  const model = cards.firstElementChild as HTMLElement;
  const items = list.map((s, i) => {
    const item = model.cloneNode(true) as HTMLElement;
    fillSlide(item, s, i, list.length);
    return item;
  });
  cards.replaceChildren(...items);
  const dots = part(root, 'hero-carousel__pagination-wrapper');
  const dot = dots.firstElementChild as HTMLElement;
  const dotOn = [...native.querySelectorAll('[class*="hero-carousel__page--is-active"]')].flatMap((d) => [...d.classList]).find((c) => c.includes('--is-active'))!;
  const buttons = list.map((s, i) => {
    const b = dot.cloneNode(true) as HTMLElement;
    b.setAttribute('aria-label', s.series.title);
    b.onclick = () => go(i);
    return b;
  });
  dots.replaceChildren(...buttons);
  let at = 0;
  const go = (n: number) => {
    at = (n + list.length) % list.length;
    items.forEach((el, i) => {
      el.classList.toggle(active, i === at);
      el.classList.toggle(off, i !== at);
      el.inert = i !== at;
    });
    buttons.forEach((b, i) => {
      b.classList.toggle(dotOn, i === at);
      b.setAttribute('aria-current', String(i === at));
    });
  };
  const [back, forward] = root.querySelectorAll<HTMLElement>('button[class*="hero-carousel__arrow--"]');
  back.onclick = () => go(at - 1);
  forward.onclick = () => go(at + 1);
  // O preenchimento da bolinha é o relógio do banner nativo: quando acaba, passa para o próximo.
  dots.addEventListener('animationend', () => go(at + 1));
  root.addEventListener('mouseenter', () => root.classList.add(paused));
  root.addEventListener('mouseleave', () => root.classList.remove(paused));
  root.addEventListener('focusin', () => root.classList.add(paused));
  root.addEventListener('focusout', () => root.classList.remove(paused));
  go(0);
  return root;
}

let heroBusy = false;
// O banner e as fileiras são conferidos a cada mudança da página: com a aba sem prioridade (jogo em tela cheia), o
// navegador atrasa setInterval para 1 s. Os dados são pedidos assim que há acesso, antes de a página montar.
let early: Promise<Slide[]> | undefined;
let shown = '';
const atHome = () => /^(?:\/[a-z]{2}(?:-[a-z0-9]{2,3})?)?\/(?:discover\/?)?$/.test(location.pathname);
function fetchAhead() {
  if (!token || !raw || !atHome()) return;
  if (raw !== shown) {
    shown = raw;
    early = undefined;
    const fresh = (series = load());
    // As fileiras na tela ficam até as novas chegarem.
    fresh.then((list) => {
      const box = document.getElementById('cr-wf');
      if (box && series === fresh) render(box, list);
    }, () => {});
  }
  if (!series) (series = load()).catch(() => {});
  if (account && !early && !heroBusy && !document.getElementById('cr-hero')) (early = series.then(slides)).catch(() => {});
}

async function placeHero() {
  const feed = document.querySelector('.erc-home .erc-feed');
  const native = feed?.querySelector<HTMLElement>(':scope > :not(#cr-hero) [class*="hero-carousel--"]');
  // O título só aparece quando o banner nativo terminou de carregar; antes disso o molde é um esqueleto.
  if (!feed || !native?.querySelector('h2') || !native.querySelector('[data-t="up-next-btn"]') || !token || !account || !raw || heroBusy || document.getElementById('cr-hero') || document.documentElement.classList.contains('cr-sem-hero')) return;
  heroBusy = true;
  try {
    const list = await (early ?? (series ??= load()).then(slides));
    if (!list.length) throw new Error('nada para mostrar');
    feed.prepend(el('div', { id: 'cr-hero' }, buildHero(native, list)));
  } catch (err) {
    // Sem os dados, fica o banner original.
    document.documentElement.classList.add('cr-sem-hero');
    console.warn('[boost] banner', err);
  } finally {
    early = undefined;
    heroBusy = false;
  }
}

// O site troca de página sem recarregar, então a fileira é conferida de tempos em tempos.
let placing = false;
async function placeRows() {
  if (placing || !token || !raw || document.getElementById('cr-wf') || !document.querySelector('.erc-home .dynamic-feed-wrapper')) return;
  placing = true;
  try {
    const list = await (series ??= load());
    // A página pode ter trocado durante a espera.
    const feed = document.querySelector('.erc-home .dynamic-feed-wrapper');
    if (!feed || document.getElementById('cr-wf')) return;
    const box = el('section', { id: 'cr-wf' });
    render(box, list);
    document.getElementById('cr-mais')?.remove();
    feed.append(box, allRows());
  } catch (err) {
    console.warn('[boost] Watchfolio', err);
    await wait(5000);
    series = early = undefined;
  } finally {
    placing = false;
  }
}
const checkHome = () => {
  fetchAhead();
  placeHero();
  placeRows();
};
setInterval(checkHome, 500);

// ---- "quero ver" do Watchfolio, junto com a watchlist do site ----
const MARCA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 2H6a1 1 0 0 0-1 1v17.056a1 1 0 0 0 1.581.814l4.838-3.455a1 1 0 0 1 1.162 0l4.838 3.455A1 1 0 0 0 19 20.056V3a1 1 0 0 0-1-1z"/></svg>';
const wanted = new Map<string, boolean>();

const freshOf = (id: string, novos: Fresh[]) => novos.find((f) => localStorage.getItem(`cr-par:${f.title}:${f.year}`)?.startsWith(`${id}|`));

/** true: em "quero ver"; false: fora do Watchfolio; undefined: já começou ou viu, e o botão não mexe nisso. */
function wants(id: string): boolean | undefined {
  if (wanted.has(id)) return wanted.get(id);
  const { ver, capas, novos } = library();
  if (ver.includes(id)) return true;
  const fresh = freshOf(id, novos);
  return fresh ? fresh.want || undefined : id in capas ? undefined : false;
}

function notice(text: string) {
  document.getElementById('cr-aviso')?.remove();
  const box = el('div', { id: 'cr-aviso', textContent: text });
  box.setAttribute('role', 'status');
  document.body.append(box);
  setTimeout(() => box.remove(), 4000);
}

async function want(id: string, valor: boolean) {
  if (wants(id) !== !valor) return;
  try {
    const pages = await Promise.all(['en-US', 'pt-BR'].map((locale) => api(`/content/v2/cms/objects/${id}?locale=${locale}`)));
    const found = pages.map((p) => p.data[0]);
    const answer = JSON.parse(await ask({ acao: 'quero_ver', cr: id, valor, nomes: found.map((f) => f.title.slice(0, 200)), ano: found[0].series_metadata?.series_launch_year, par: freshOf(id, library().novos)?.id }));
    if (answer.erro) return notice(answer.erro === 'nao_achei' ? T.noMatch : answer.erro === 'sem_permissao' ? T.noAccess : T.failed);
    if (answer.desfecho === 'nao_mexi') wanted.delete(id);
    else wanted.set(id, valor);
    if (!valor) notice(T[answer.desfecho as 'saiu']);
    await sync();
    // O clique já disse qual página é esta série: guarda, para não procurar por nome.
    const fresh = library().novos.find((f) => f.id === answer.id);
    if (fresh) localStorage.setItem(`cr-par:${fresh.title}:${fresh.year}`, `${id}|${Date.now()}`);
  } catch (err) {
    console.warn('[boost] quero ver', err);
    notice(T.failed);
  }
}

// O nome do episódio no meio dos controles do player, num espaço que o site deixa vazio.
setInterval(() => {
  const slot = document.querySelector('[data-testid="bottom-left-controls-stack"]')?.nextElementSibling;
  const link = document.querySelector<HTMLAnchorElement>('.erc-watch-episode .show-title-link');
  const show = link?.textContent ?? '';
  const heading = document.querySelector('.erc-watch-episode .current-media-wrapper h1');
  const title = heading?.textContent ?? '';
  // "E1 - Nome" não diz a temporada; com o episódio carregado vira "S02E01 · Nome".
  const season = pictures.get(location.pathname.match(WATCH)?.[1] ?? '')?.code;
  const name = season ? title.replace(/^E\d+\s*[-–]\s*/, `${season} · `) : title;
  // Troca só o texto do nó que o site criou, para ele continuar atualizando o título.
  if (name !== title && heading?.firstChild instanceof Text) heading.firstChild.data = name;
  if (!slot || !name) return;
  let box = slot.querySelector<HTMLElement>('#cr-titulo');
  if (!box) slot.append((box = el('div', { id: 'cr-titulo' })));
  if (box.textContent !== show + name) box.replaceChildren(...(link ? [el('a', { href: link.href, textContent: show })] : []), name);
  nextCard();
  episodesButton();
  pauseCard(show, name);
}, 500);

let moved = Date.now();
for (const type of ['mousemove', 'pointerdown', 'keydown']) addEventListener(type, () => {
  moved = Date.now();
  document.getElementById('cr-pausa')?.classList.remove('ativa');
}, true);

// Pausado e com o mouse parado por 3 segundos: mostra série, episódio e resumo, como a Netflix.
function pauseCard(show: string, name: string) {
  const video = inPage();
  if (!video?.paused || video.ended || !video.currentTime || document.querySelector('.player-container [role="menu"], #cr-lista')) moved = Date.now();
  let box = document.getElementById('cr-pausa');
  if (!box) document.querySelector('.player-container')?.append((box = el('div', { id: 'cr-pausa' })));
  const about = document.querySelector('.erc-watch-episode [data-t="expandable-section"] p')?.textContent ?? '';
  if (box && box.dataset.key !== name + about) {
    box.dataset.key = name + about;
    box.replaceChildren(el('small', { textContent: T.watching }), el('strong', { textContent: show || name }), ...(show ? [el('b', { textContent: name })] : []), el('p', { textContent: about }));
  }
  box?.classList.toggle('ativa', Date.now() - moved > 3000);
}

type Next = { title: string; about: string; image: string };
const nextInfo = new Map<string, Next | undefined>();
async function loadNext(id: string) {
  nextInfo.set(id, undefined);
  try {
    const ep = (await api(`/content/v2/cms/objects/${id}?locale=${PT ? 'pt-BR' : 'en-US'}`)).data[0];
    await numbering([ep.episode_metadata]);
    const sizes: { source: string; width: number }[] = ep.images?.thumbnail?.[0] ?? [];
    nextInfo.set(id, { title: [ep.episode_metadata && code(ep.episode_metadata), ep.title].filter(Boolean).join(' · '), about: ep.description ?? '', image: (sizes.find((i) => i.width >= 400) ?? sizes.at(-1))?.source ?? '' });
  } catch (err) {
    console.warn('[boost] próximo episódio', err);
  }
}

// O próximo episódio com imagem, nome e resumo: no botão do player.
function nextCard() {
  const card = document.querySelector<HTMLElement>('.erc-watch-episode [data-t="next-episode"]');
  const id = card?.querySelector<HTMLAnchorElement>('a[href*="/watch/"]')?.href.match(/\/watch\/(G[0-9A-Z]+)/)?.[1];
  const button = document.querySelector<HTMLElement>('[data-testid="next-episode-button"]');
  const old = document.getElementById('cr-prox');
  if (!card || !id || !button) return old?.remove();
  if (!nextInfo.has(id) && token) loadNext(id);
  const info = nextInfo.get(id);
  if (old?.dataset.id === id && old.parentElement === button.parentElement) return;
  old?.remove();
  if (!info) return;
  const box = el('div', { id: 'cr-prox' }, el('button', { type: 'button', onclick: () => button.click() },
    el('small', { textContent: T.nextEp }), el('img', { src: info.image, alt: '' }), el('div', {}, el('b', { textContent: info.title }), el('p', { textContent: info.about }))));
  box.dataset.id = id;
  button.after(box);
}

// ---- episódios da temporada no player ----
/** Onde o episódio aberto está na lista, e o id de cada um no mesmo áudio: a lista traz só uma das versões. */
function locate(all: any[], id: string, audio: string) {
  return {
    at: all.findIndex((e) => e.id === id || e.versions?.some((v: any) => v.guid === id)),
    ids: all.map((e): string => e.versions?.find((v: any) => v.audio_locale === audio)?.guid ?? e.id),
  };
}

type Listed = { href: string; title: string; about: string; image: string; minutes: number };
const seasonInfo = new Map<string, { at: number; eps: Listed[] } | undefined>();
async function loadSeason(id: string) {
  seasonInfo.set(id, undefined);
  try {
    const m = (await api(`/content/v2/cms/objects/${id}?${LANG}`)).data[0]?.episode_metadata;
    // Filme não tem temporada.
    if (!m) return;
    const all: any[] = (await api(`/content/v2/cms/seasons/${m.season_id}/episodes?${LANG}`)).data;
    await numbering([m, ...all]);
    const { at, ids } = locate(all, id, m.audio_locale);
    if (at < 0 || all.length < 2) return;
    seasonInfo.set(id, { at, eps: all.map((e, i) => {
      const sizes: { source: string; width: number }[] = e.images?.thumbnail?.[0] ?? [];
      return { href: `${BASE}/watch/${ids[i]}/${e.slug_title}`, title: [code(e), e.title].filter(Boolean).join(' · '), about: e.description ?? '', image: (sizes.find((s) => s.width >= 320) ?? sizes.at(-1))?.source ?? '', minutes: Math.round((e.duration_ms ?? 0) / 60000) };
    }) });
  } catch (err) {
    console.warn('[boost] episódios', err);
    setTimeout(() => seasonInfo.delete(id), 10_000);
  }
}

function closeList() {
  const panel = document.getElementById('cr-lista'), button = document.querySelector<HTMLElement>('#cr-eps button');
  if (!panel) return;
  const inside = panel.contains(document.activeElement);
  panel.remove();
  button?.setAttribute('aria-expanded', 'false');
  if (inside) button?.focus({ preventScroll: true });
}

function openList(id: string, { at, eps }: { at: number; eps: Listed[] }) {
  const list = el('ul', {}, ...eps.map((ep, i) => {
    const link = el('a', { href: ep.href, onclick: (e) => {
      if (i === at) e.preventDefault();
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) closeList();
    } },
      el('img', { src: ep.image, alt: '', loading: 'lazy' }),
      el('div', {}, el('b', { textContent: ep.title }), el('small', { textContent: [i === at && T.playing, ep.minutes && `${ep.minutes} min`].filter(Boolean).join(' · ') }), el('p', { textContent: ep.about })));
    if (i === at) link.ariaCurrent = 'true';
    return el('li', {}, link);
  }));
  const panel = el('section', { id: 'cr-lista' }, el('header', {}, el('h2', { textContent: EPISODES }), el('span', { textContent: T.remain(eps.length - 1 - at) })), list);
  panel.dataset.id = id;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', EPISODES);
  // Setas e espaço rolam a lista, em vez de mexer no vídeo.
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') closeList();
  };
  document.querySelector('.player-container')?.append(panel);
  document.querySelector('#cr-eps button')?.setAttribute('aria-expanded', 'true');
  const current = list.querySelector<HTMLElement>('[aria-current]')!;
  current.focus({ preventScroll: true });
  // O atual no topo: embaixo dele ficam os próximos.
  list.scrollTop = current.offsetTop - list.offsetTop;
}
addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest?.('#cr-lista, #cr-eps')) closeList();
}, true);

function episodesButton() {
  const id = location.pathname.match(WATCH)?.[1] ?? '';
  if (id && !seasonInfo.has(id) && token) loadSeason(id);
  const old = document.getElementById('cr-eps'), info = seasonInfo.get(id);
  if (document.getElementById('cr-lista')?.dataset.id !== id) closeList();
  if (old && old.dataset.id !== id) old.remove();
  const track = document.querySelector<HTMLElement>('[data-testid="track-selection-button"]');
  const next = [...document.querySelector('[data-testid="bottom-right-controls-stack"]')?.children ?? []].find((c) => c.contains(track));
  if (!info || !track || !next || document.getElementById('cr-eps')) return;
  const label = `${EPISODES} · ${T.remain(info.eps.length - 1 - info.at)}`;
  const button = el('button', { type: 'button', className: track.className, title: label, innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"></svg>', onclick: (e) => {
    // O player dá play ou pausa com qualquer clique que chega nele.
    e.stopPropagation();
    if (document.getElementById('cr-lista')) closeList();
    else openList(id, info);
  } });
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-expanded', 'false');
  const box = el('div', { id: 'cr-eps' }, button);
  box.dataset.id = id;
  next.before(box);
}

// Links das fileiras, do banner e da lista de episódios trocam de página sem recarregar, como os do site: o roteador dele ouve o popstate.
document.addEventListener('click', (e) => {
  const link = (e.target as Element).closest<HTMLAnchorElement>(':is(#cr-hero, #cr-wf, #cr-titulo, #cr-lista) a[href]');
  if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  history.pushState({ usr: null, key: Math.random().toString(36).slice(2, 10), idx: (history.state?.idx ?? 0) + 1 }, '', link.href);
  dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  scrollTo(0, 0);
});

// O botão de watchlist do site também põe e tira do "quero ver" do Watchfolio.
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const site = target.closest('[data-t="add-to-watchlist-btn"], [data-t="remove-from-watchlist-btn"]');
  if (site) {
    const card = site.closest('[data-t$="-card"], [data-t$="-card "], [class*="browse-card--"]');
    const id = (card ? card.querySelector<HTMLAnchorElement>('a[href*="/series/"]')?.href : location.href)?.match(/\/series\/(G[0-9A-Z]+)/)?.[1];
    if (id) want(id, site.matches('[data-t="add-to-watchlist-btn"]'));
  }
  // O nome da série só era link no cartão que aparecia por cima.
  const name = target.closest('[class*="playable-card__show-title--"]');
  if (name) name.closest('[class*="playable-card--"]')?.parentElement?.querySelector<HTMLElement>('[data-t="series-title"]')?.click();
}, true);

// Cartão de vídeo da home: arte do anime parado; com o mouse em cima, a cena e o nome do episódio.
// O cartão fica cinza até a arte chegar (data-cr-pronto) e aparece uma vez só. Se nada chegar, o CSS o mostra em 4 s.
const WATCH = /\/watch\/(G[0-9A-Z]+)/;
type Picture = { src: string; name: string; code: string; about?: string };
const PICTURES = `cr-cenas4-${PT ? 'pt' : 'en'}`;
const pictures = new Map<string, Picture | undefined>();
try {
  const { at, list } = JSON.parse(localStorage.getItem(PICTURES) ?? '{}');
  if (Date.now() - at < 7 * 864e5) for (const [id, p] of list) pictures.set(id, p);
} catch (err) {
  console.warn('[boost] cenas guardadas', err);
}
// ---- página da obra ----
const EPISODES = PT ? 'Episódios' : 'Episodes';
type Up = { id: string; playhead: number; ms: number };
let up: { series: string; info?: Up | null } | undefined;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let choosing = false;
// O menu do site só existe aberto. Aqui ele abre escondido, para ler as temporadas ou escolher uma.
async function withSeasons(trigger: HTMLElement, use: (options: HTMLElement[]) => void) {
  if (choosing) return;
  choosing = true;
  try {
    // Espera o clique da pessoa terminar: se o menu abrir durante ele, o site o trata como clique fora e fecha.
    await wait(0);
    const menu = trigger.parentElement!;
    const find = () => [...menu.querySelectorAll<HTMLElement>('[role="option"]')];
    if (!find().length) trigger.click();
    for (let i = 0; i < 20 && !find().length; i++) await wait(50);
    use(find());
    await wait(50);
    if (find().length) trigger.click();
  } finally {
    choosing = false;
  }
}

function seasonTabs() {
  const slot = document.querySelector<HTMLElement>('.erc-series .seasons-select');
  if (!slot) return;
  const single = slot.querySelector('.cr-episodios');
  const trigger = slot.querySelector<HTMLElement>('.erc-seasons-select [class*="dropdown-trigger--"]');
  const old = slot.querySelector<HTMLElement>('.cr-temporadas');
  if (!trigger) {
    old?.remove();
    if (!single && slot.querySelector('h4')) slot.append(el('h2', { className: 'cr-episodios', textContent: EPISODES }));
    return;
  }
  single?.remove();
  const page = location.pathname;
  // shortcut: em janela estreita o menu do site cobre a tela inteira, então fica o seletor dele, na ordem dele. Trocar se for usar assim.
  if (innerWidth < 800) return void old?.remove();
  if (old?.dataset.page === page) {
    const now = trigger.querySelector('[class*="title-truncated-text--"]')?.textContent;
    const tabs = [...old.querySelectorAll<HTMLElement>('li > button')];
    // Duas temporadas podem ter o mesmo nome: só troca se a marcada não bate com a do site.
    if (!choosing && now && !tabs.some((t) => t.ariaCurrent && t.title === now)) tabs.forEach((t, i) => (t.ariaCurrent = i === tabs.findIndex((x) => x.title === now) ? 'true' : null));
    return;
  }
  withSeasons(trigger, (options) => {
    if (!options.length || location.pathname !== page) return;
    const names = [document.querySelector('.erc-series h1')?.textContent ?? '', page.split('/').pop() ?? ''];
    const titles = options.map((o) => o.querySelector('[class*="extended-option__text--"]')?.textContent ?? o.textContent ?? '');
    const seasons = arrange(options.map((o, i) => ({ title: titles[i], count: Number(o.querySelector('[class*="extended-option__description--"]')?.textContent?.match(/\d+/)?.[0] ?? 99) })), names);
    const list = el('ul', {}, ...seasons.map((season, place) => {
      const tab = el('button', { type: 'button', title: titles[season.at], onclick: async () => {
        // O menu ainda pode estar em uso, por outro clique ou pela montagem das abas.
        while (choosing) await wait(30);
        withSeasons(trigger, (fresh) => {
          if (!fresh[season.at]) return;
          fresh[season.at].click();
          for (const other of list.querySelectorAll('button')) other.ariaCurrent = other === tab ? 'true' : null;
        });
        tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      } }, el('b', { textContent: season.top }), ...(season.sub ? [el('small', { textContent: season.sub })] : []));
      if (options[season.at].className.includes('--is-active')) tab.ariaCurrent = 'true';
      return el('li', { className: !season.main && seasons[place - 1]?.main ? 'cr-extras' : '' }, tab);
    }));
    const prev = arrow(T.prev, 'esq', list), next = arrow(T.next, 'dir', list);
    const edges = () => {
      prev.hidden = list.scrollLeft < 8;
      next.hidden = list.scrollLeft > list.scrollWidth - list.clientWidth - 8;
    };
    list.addEventListener('scroll', edges, { passive: true });
    new ResizeObserver(edges).observe(list);
    slot.querySelector('.cr-temporadas')?.remove();
    const box = el('nav', { className: 'cr-temporadas' }, list, prev, next);
    box.dataset.page = page;
    slot.append(box);
    const active = list.querySelector<HTMLElement>('[aria-current]');
    if (active) list.scrollLeft = active.offsetLeft + active.offsetWidth / 2 - list.clientWidth / 2;
  });
}

async function loadUp(series: string) {
  up = { series };
  const next = await api(`/content/v2/discover/up_next/${series}?${LANG}`).then((r) => r?.data?.[0], (err) => console.warn('[boost] continuar', err));
  if (up?.series !== series) return;
  up.info = next ? { id: next.panel.id, playhead: next.fully_watched ? 0 : next.playhead ?? 0, ms: next.panel.episode_metadata?.duration_ms ?? 0 } : null;
  stills();
}

// O botão principal mostra a cena, o nome e quanto falta do episódio.
function resumeCard(info: (id?: string) => Picture | undefined) {
  const series = location.pathname.match(/\/series\/(G[0-9A-Z]+)/)?.[1];
  if (!series) return void (up = undefined);
  if (up?.series !== series && token) loadUp(series);
  for (const link of document.querySelectorAll<HTMLElement>('[class*="hero-body"] a[href*="/watch/"]')) {
    const id = link.getAttribute('href')?.match(WATCH)?.[1];
    const ep = info(id);
    if (!ep || up?.info === undefined || link.dataset.crEp === id) continue;
    link.dataset.crEp = id;
    link.querySelector('.cr-continua')?.remove();
    const label = link.textContent?.trim().replace(/\s+(?:(?:[ST]\d+ )?E\d+|S\d+E\d+)$/, '') ?? '';
    const seen = up.info?.id === id && up.info?.ms ? up.info.playhead / up.info.ms * 1e5 : 0;
    const bar = seen ? [el('i', {}, el('i'))] : [];
    if (bar[0]) (bar[0].firstElementChild as HTMLElement).style.width = `${Math.min(100, seen)}%`;
    link.append(el('span', { className: 'cr-continua' },
      el('span', { className: 'cr-cena-ep' }, el('img', { src: ep.src, alt: '' }), ...bar),
      el('span', {}, el('small', { textContent: label }), el('b', { textContent: [ep.code, ep.name].filter(Boolean).join(' · ') }),
        ...(seen ? [el('small', { textContent: T.left(Math.max(1, Math.floor(up.info!.ms / 60000 - up.info!.playhead / 60))) })] : []))));
  }
}

// Episódios em lista: número, cena, nome com sinopse e duração.
function episodeRows(info: (id?: string) => Picture | undefined) {
  for (const card of document.querySelectorAll<HTMLElement>('.erc-series .erc-season-episode-list [class*="playable-card--"]')) {
    const id = card.querySelector('a[href*="/watch/"]')?.getAttribute('href')?.match(WATCH)?.[1];
    const ep = info(id);
    const title = card.querySelector('[class*="playable-card__title--"]'), body = card.querySelector('[class*="playable-card__body--"]');
    if (!title || !body) continue;
    const walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const text = walk.nextNode() as Text | null;
    const found = text?.data.match(/^([A-Z]*\d[\w.]*)\s*[-–]\s*(.+)$/s);
    const put = (parent: Element, className: string, value: string) => {
      const line = parent.querySelector(`:scope > .${className}`) ?? parent.appendChild(el('span', { className }));
      if (line.textContent !== value) line.textContent = value;
    };
    if (text && found) {
      card.dataset.crNum = found[1].replace(/^E/, '');
      text.data = found[2];
    }
    // O número na temporada em destaque; o do site em cinza, quando são diferentes.
    const site = card.dataset.crNum ?? '', local = /^\d+$/.test(site) && ep?.code.match(/^S\d+E(\d+)$/)?.[1];
    const number = local ? String(Number(local)) : site;
    put(card, 'cr-num', number);
    (card.querySelector('.cr-num') as HTMLElement).dataset.site = number === site ? '' : site;
    put(card, 'cr-tempo', card.querySelector('[class*="playable-thumbnail__duration--"]')?.textContent ?? '');
    if (ep) put(body, 'cr-sobre', ep.about ?? '');
  }
  for (const control of document.querySelectorAll<HTMLElement>('.erc-series .top-controls > [class*="dropdown--"]')) control.title = control.querySelector('.trigger-title')?.textContent ?? '';
}

let retry: ReturnType<typeof setTimeout> | undefined;
function stills() {
  const missing = new Set<string>();
  const info = (id?: string) => (id && !pictures.has(id) && missing.add(id), id ? pictures.get(id) : undefined);
  for (const card of document.querySelectorAll<HTMLElement>('.erc-home :is([class*="playable-card--"], [class*="release-episode-card-base--"])')) {
    const release = card.matches('[class*="release-episode-card-base--"]');
    const box = card.querySelector('[class*="playable-thumbnail__image--"], [class*="release-episode-card__thumbnail--"]');
    const id = (kind: string) => card.querySelector(`a[href*="/${kind}/"]`)?.getAttribute('href')?.match(/\/(?:watch|series)\/([^/?]+)/)?.[1];
    const ep = info(id('watch')), picture = release ? ep : info(id('series'));
    if (!box || !ep || !picture) continue;
    const ready = () => (card.dataset.crPronto = '');
    if (!picture.src) ready();
    else {
      const img = box.querySelector<HTMLImageElement>('.cr-horizontal, .cr-cena') ?? box.appendChild(el('img', { className: release ? 'cr-cena' : 'cr-horizontal', alt: '' }));
      if (img.src !== picture.src) {
        img.onload = img.onerror = ready;
        img.src = picture.src;
      }
      // O onload espera a fila do site (até 500 ms); a imagem guardada já está pronta antes dele.
      if (img.complete) ready();
    }
    const lines = [[box, 'cr-legenda', ep.name], [release ? null : card.querySelector('[class*="playable-card__body--"]'), 'cr-ep', ep.code]] as const;
    for (const [parent, className, text] of lines) {
      const line = parent && (parent.querySelector(`.${className} > span`) ?? parent.appendChild(el('span', { className }, el('span'))).firstElementChild);
      if (line && line.textContent !== text) line.textContent = text;
    }
  }
  // Histórico e busca: série em cima, temporada, episódio e nome embaixo, como na home.
  for (const card of document.querySelectorAll<HTMLElement>('[class*="history-playable-card--"], .erc-search-results [class*="search-episode-card--"]')) {
    const ep = info(card.querySelector('a[href*="/watch/"]')?.getAttribute('href')?.match(WATCH)?.[1]);
    const body = card.querySelector('[class*="card__body--"]');
    if (!ep || !body) continue;
    const text = [ep.code, ep.name].filter(Boolean).join(' · ');
    const line = body.querySelector('.cr-ep') ?? body.appendChild(el('span', { className: 'cr-ep' }));
    if (line.textContent !== text) line.textContent = text;
    const date = card.querySelector('[class*="history-playable-card__footer-meta--"]')?.textContent, box = card.querySelector('[class*="card__thumbnail-wrapper--"]');
    if (date && box && !box.querySelector('.cr-legenda')) box.append(el('span', { className: 'cr-legenda' }, el('span', { textContent: date })));
  }
  // "Continue: E1" e "Start Watching S1 E1" passam a dizer a temporada do mesmo jeito que o resto.
  for (const text of document.querySelectorAll('[class*="watchlist-card-subtitle--"], [class*="hero-body"] a[href*="/watch/"] [class*="button__cta"] span')) {
    const node = text.firstChild;
    if (!(node instanceof Text) || !/\s(?:[ST]\d+ )?E\d+$/.test(node.data)) continue;
    const link = text.closest('a[href*="/watch/"]') ?? text.closest('[class*="watchlist-card--"]')?.querySelector('a[href*="/watch/"]');
    const ep = info(link?.getAttribute('href')?.match(WATCH)?.[1]);
    if (ep?.code) node.data = node.data.replace(/(?:[ST]\d+ )?E\d+$/, ep.code);
    // Filme e especial não têm temporada: o "T2 E1" do site some.
    else if (ep) node.data = node.data.replace(/:?\s(?:[ST]\d+ )?E\d+$/, '');
  }
  seasonTabs();
  resumeCard(info);
  episodeRows(info);
  info(location.pathname.match(WATCH)?.[1]);
  if (!missing.size) return;
  // Página aberta direto: o acesso à API pode chegar depois da última mudança na tela.
  if (!token) {
    clearTimeout(retry);
    retry = setTimeout(stills, 300);
    return;
  }
  const ids = [...missing].slice(0, 50);
  for (const id of ids) pictures.set(id, undefined);
  api(`/content/v2/cms/objects/${ids.join(',')}?${LANG}`).then(async ({ data }) => {
    await numbering(data.map((d: any) => d.episode_metadata));
    for (const d of data) {
      const sizes: { source: string; width: number }[] = (d.images?.poster_wide ?? d.images?.thumbnail)?.[0] ?? [];
      pictures.set(d.id, { src: (sizes.find((s) => s.width >= 480) ?? sizes.at(-1))?.source ?? '', name: d.title ?? '', code: d.episode_metadata ? code(d.episode_metadata) : '', ...(d.type === 'episode' && { about: d.description ?? '' }) });
    }
    const list = [...pictures].filter(([, p]) => p).slice(-300);
    localStorage.setItem(PICTURES, JSON.stringify({ at: Date.now(), list }));
    stills();
  }).catch((err) => console.warn('[boost] cenas', err));
}

// Todo cartão de anime diz a mesma coisa: episódios e se tem dublagem.
function dress() {
  stills();
  for (const tags of document.querySelectorAll<HTMLElement>(':is([class*="browse-card__footer--"], [class*="search-show-card__footer--"]) [data-t$="meta-tags"], [data-t="search-card-meta"]')) {
    const card = tags.closest('[class*="browse-card--"], [class*="search-show-card--"]');
    const count = card?.querySelector('[data-t="meta-info"]')?.textContent?.match(/\d+(?=\D*$)/)?.[0];
    const text = [count && T.eps(Number(count)), tags.querySelector('[data-t="audio-svg"]') ? T.isDub : T.isSub].filter(Boolean).join(' · ');
    const footer = tags.closest('[class*="__footer--"]')!;
    const line = footer.querySelector('.cr-meta') ?? footer.appendChild(el('span', { className: 'cr-meta' }));
    if (line.textContent !== text) line.textContent = text;
  }
  // A busca devolve o mesmo episódio uma vez por idioma; fica um.
  const seen = new Set<string>();
  for (const card of document.querySelectorAll('.episodes-results-cards-wrapper > *')) {
    const name = [...card.querySelectorAll('[class*="search-episode-card__body--"] :is([data-t="series-title"], [data-t="episode-title"])')].map((n) => n.textContent).join('|');
    card.classList.toggle('cr-repetido', !!name && seen.has(name));
    seen.add(name);
  }
  // A busca pede capas de 60px; aqui elas aparecem grandes.
  for (const img of document.querySelectorAll<HTMLImageElement>('[class*="search-show-card--is-small"] [class*="__original--"][src*="width=60"]')) img.src = img.src.replace(/width=60(,|%2C)height=90/, 'width=480$1height=720');
}
// Antes da próxima pintura, para nenhum cartão aparecer cru; no player, com folga, para não pesar no vídeo.
let dressing = false;
new MutationObserver(() => {
  checkHome();
  if (dressing) return;
  dressing = true;
  const run = () => ((dressing = false), dress());
  if (location.pathname.includes('/watch/')) setTimeout(run, 200);
  else requestAnimationFrame(run);
// characterData: ao trocar de temporada, o site reaproveita a linha do episódio e muda só o texto.
}).observe(document.documentElement, { childList: true, characterData: true, subtree: true });
