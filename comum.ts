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
