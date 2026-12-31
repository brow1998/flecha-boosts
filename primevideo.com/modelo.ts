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
