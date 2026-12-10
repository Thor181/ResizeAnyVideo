// Поиск видео на странице и контейнера плеера вокруг него.
(() => {
  const MIN_W = 200;
  const MIN_H = 110;
  const MAX_CLIMB = 15;

  /** Shadow root элемента, в том числе закрытый (chrome.dom доступен контент-скриптам). */
  function shadowOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-')) return null;
    try {
      return globalThis.chrome?.dom?.openOrClosedShadowRoot(el) ?? null;
    } catch {
      return null;
    }
  }

  /** querySelectorAll, который заходит в shadow root. onRoot вызывается для каждого найденного. */
  function deepQuery(root, selector, onRoot) {
    const found = [];
    const visit = (node) => {
      for (const el of node.querySelectorAll('*')) {
        if (el.matches(selector)) found.push(el);
        const shadow = shadowOf(el);
        if (shadow) {
          onRoot?.(shadow);
          visit(shadow);
        }
      }
    };
    const own = root.nodeType === Node.ELEMENT_NODE ? shadowOf(root) : null;
    if (own) {
      onRoot?.(own);
      visit(own);
    }
    visit(root);
    return found;
  }

  /** Родитель в отрисованном дереве: учитывает слоты и границы shadow DOM. */
  function flatParent(el) {
    if (el.assignedSlot) return el.assignedSlot;
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  const isPageRoot = (el) => !el || el === document.body || el === document.documentElement;
  const area = (r) => r.width * r.height;

  function isBigEnough(el) {
    const r = el.getBoundingClientRect();
    return r.width >= MIN_W && r.height >= MIN_H && getComputedStyle(el).visibility !== 'hidden';
  }

  const largest = (els) => els.reduce((best, el) => {
    const size = area(el.getBoundingClientRect());
    return !best || size > best.size ? { el, size } : best;
  }, null)?.el ?? null;

  /**
   * Самое большое видимое видео или iframe, из которого пришёл сигнал о видео.
   * hasVideo(iframe) отвечает, был ли такой сигнал.
   */
  function findMedia(root, hasVideo, onRoot) {
    const all = deepQuery(root, 'video, iframe', onRoot);
    return largest(all.filter((el) => (el.localName === 'video' || hasVideo(el)) && isBigEnough(el)));
  }

  /** Что внутри выбранного вручную элемента нужно растягивать вместе с ним. */
  function findFill(target) {
    if (target.matches('video, iframe, canvas, embed, object, img')) return target;
    const videos = deepQuery(target, 'video').filter(isBigEnough);
    if (videos.length) return largest(videos);
    const other = largest(deepQuery(target, 'iframe, canvas, embed, object').filter(isBigEnough));
    const enough = other
      && area(other.getBoundingClientRect()) > area(target.getBoundingClientRect()) / 2;
    return enough ? other : target;
  }

  /** Предок — это плеер, если он почти совпадает с видео или держит его по центру (чёрные поля). */
  function looksLikePlayer(outer, inner) {
    const ratio = area(outer) / area(inner);
    if (ratio <= 1.15) return true;
    const gapX = Math.abs((inner.left - outer.left) - (outer.right - inner.right));
    const gapY = Math.abs((inner.top - outer.top) - (outer.bottom - inner.bottom));
    const touches = outer.width - inner.width < 4 || outer.height - inner.height < 4;
    return ratio <= 2 && touches && gapX < 4 && gapY < 4;
  }

  /** Поднимается от видео к самому внешнему элементу, который всё ещё является плеером. */
  function findPlayer(media) {
    const inner = media.getBoundingClientRect();
    let best = media;
    let el = flatParent(media);
    for (let i = 0; i < MAX_CLIMB && !isPageRoot(el); i++, el = flatParent(el)) {
      if (deepQuery(el, 'video, iframe').filter(isBigEnough).length > 1) break;
      const outer = el.getBoundingClientRect();
      // Обёртки нулевой высоты и display: contents размера не задают — смотрим выше.
      if (area(outer) < area(inner) / 2) continue;
      if (getComputedStyle(el).display === 'inline') continue;
      if (!looksLikePlayer(outer, inner)) break;
      best = el;
    }
    return best;
  }

  (globalThis.RAV ??= {}).finder = {
    shadowOf, deepQuery, flatParent, isPageRoot, isBigEnough, findMedia, findFill, findPlayer,
  };
})();
