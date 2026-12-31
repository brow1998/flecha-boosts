// Boost da HBO Max, usa comum: home com as suas fileiras primeiro e a barra de player igual à dos outros sites.

// ---- dados do site ----
type Node_ = { id: string; type: string; attributes: any; relationships?: Record<string, { data: any }> };
type Doc = { included?: Node_[] };

// A API só responde com os cabeçalhos do próprio site. Ficam na memória da página, e só voltam para o endereço de onde vieram.
let base = '', headers: Record<string, string> = {}, ready = () => {};
const known = new Promise<void>((done) => (ready = done));
window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
  const url = input instanceof Request ? input.url : String(input), cms = url.match(/^https:\/\/[\w.-]+\.api\.hbomax\.com\/cms\//)?.[0];
  const sent = cms && new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (cms && sent && sent.has('x-wbd-session-state')) {
    base = cms;
    headers = Object.fromEntries([...sent].filter(([name]) => !name.startsWith('trace')));
    ready();
  }
  return nativeFetch.call(this, input, init);
};
async function cms(path: string): Promise<Doc> {
  await known;
  const res = await nativeFetch(base + path, { credentials: 'include', headers });
  if (!res.ok) throw new Error(`${res.status} em ${path.split('?')[0]}`);
  return res.json();
}

/** Segue as ligações de um item até os itens de verdade, que vêm soltos em `included`. */
function linked(doc: Doc, node: Node_ | undefined, name: string): Node_[] {
  const refs = [node?.relationships?.[name]?.data ?? []].flat() as { id: string; type: string }[];
  return refs.flatMap((ref) => doc.included?.find((i) => i.id === ref.id && i.type === ref.type) ?? []);
}
const ofType = (doc: Doc, type: string) => doc.included?.filter((i) => i.type === type) ?? [];
function image(doc: Doc, node: Node_ | undefined, ...kinds: string[]) {
  const all = linked(doc, node, 'images');
  const src = kinds.map((kind) => all.find((i) => i.attributes.kind === kind)).find(Boolean)?.attributes.src;
  // O servidor só aceita alguns tamanhos.
  return src ? `${src}?h=300&f=webp` : '';
}

// ---- home ----
const rowsBox = () => (location.pathname === '/' ? document.querySelector('[data-testid^="home-page-rail"]')?.closest<HTMLElement>('[data-testid="restoration_container"]') : null);
function home() {
  const box = rowsBox();
  // O site reaproveita a mesma caixa nas outras páginas.
  if (!box) return document.querySelector('.hb-caixa')?.classList.remove('hb-caixa');
  for (const row of box.children) row.classList.toggle('hb-meu', !!row.querySelector('[data-testid^="home-page-rail-continue-watching"], [data-testid^="home-page-rail-my-list"]'));
  box.classList.add('hb-caixa');
}
homeSteps.push(home);
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  // Aba escondida não tem requestAnimationFrame.
  setTimeout(() => {
    queued = false;
    homeSteps.forEach((step) => step());
  }, 50);
}).observe(document, { childList: true, subtree: true });

// ---- player ----
/** O site deixa na página cópias desligadas de alguns botões. */
const part = (name: string) => document.querySelector<HTMLElement>(`[data-testid="${name}"]:not([disabled])`);
const visible = (node: Element | null | undefined) => !!node && getComputedStyle(node).visibility === 'visible' && getComputedStyle(node).opacity !== '0';
const playing = () => (part('overlay-root') && location.pathname.match(/^\/video\/watch\/([\w-]+)/)?.[1]) || '';
const tracksOpen = () => visible(part('track_selector'));

async function seasonOf(id: string): Promise<Season | undefined> {
  const doc = await cms(`routes/video/watch/${id}?include=default&page[items.size]=1`);
  const now = ofType(doc, 'video').find((v) => v.id === id), show = linked(doc, now, 'show')[0], season = now?.attributes.seasonNumber;
  const rail = ofType(doc, 'collection').find((c) => /show-episodes/.test(c.attributes.name));
  if (!show || !season || !rail) return;
  const list = await cms(`collections/${rail.id}?include=default&pf[show.id]=${show.id}&pf[seasonNumber]=${season}&page[items.size]=100`);
  const eps = ofType(list, 'video').filter((v) => v.attributes.videoType === 'EPISODE' && v.attributes.seasonNumber === season)
    .sort((a, b) => a.attributes.episodeNumber - b.attributes.episodeNumber)
    .map((v) => ({
      id: v.id, show: show.attributes.name, title: `${v.attributes.episodeNumber}. ${v.attributes.name}`, about: v.attributes.description ?? '',
      image: image(list, v, 'default', 'cover-artwork'), minutes: Math.round((linked(list, v, 'edit')[0]?.attributes.duration ?? 0) / 60_000), href: `/video/watch/${v.id}`,
    }));
  const at = eps.findIndex((e) => e.id === id);
  return at < 0 ? undefined : { at, eps };
}

/** O site tem um botão só para tudo que pula; o texto diz o quê: "Ignorar abertura", ou só "Ignorar" no recap. */
const skip = (name: RegExp) => () => {
  const button = part('player-ux-skip-button');
  // Só visibility: a opacidade dele acompanha a dos controles.
  return button && getComputedStyle(button).visibility === 'visible' && name.test(button.textContent?.trim() ?? '') ? button : null;
};
playerKit({
  id: playing, stage: () => part('overlay-root'), info: seasonOf,
  video: () => document.querySelector<HTMLVideoElement>('[data-testid="playerContainer"] video'),
  shown: () => tracksOpen() || visible(document.querySelector('[data-testid="playback_controls"] > div')),
  title: () => [part('player-ux-asset-title')?.textContent ?? '', `${part('player-ux-season-episode')?.textContent ?? ''} ${part('player-ux-asset-subtitle')?.textContent ?? ''}`.replace(/\s+/g, ' ').trim()],
  busy: tracksOpen,
  seek: (seconds) => part(seconds < 0 ? 'player-ux-skip-back-button' : 'player-ux-skip-forward-button')?.click(),
  site: { tracks: () => part(tracksOpen() ? 'player-ux-track-dismiss-button' : 'player-ux-track-selector-button'), full: () => part('player-ux-fullscreen-button') },
  skips: { intro: skip(/abertura|introdu|intro/i), recap: skip(/^ignorar$|recap|resumo/i) },
});
// O menu de faixas virou um painel pequeno: clicar fora fecha, como nos outros.
addEventListener('pointerdown', (e) => {
  if (tracksOpen() && !(e.target as Element).closest('[data-testid="track_selector"], #wf-barra')) part('player-ux-track-dismiss-button')?.click();
}, true);
