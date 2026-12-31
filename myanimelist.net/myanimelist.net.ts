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
