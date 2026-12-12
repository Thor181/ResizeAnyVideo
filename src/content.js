// Верхний фрейм: хранит настройку домена, применяет её и отвечает popup.
(() => {
  if (window !== window.top) return;
  const { finder, selector, resizer, overlay, picker, geometry } = RAV;

  const host = location.hostname.replace(/^www\./, '') || 'local-files';
  const KEY = `site:${host}`;
  const AUTO = { mode: 'auto' };

  // Запись домена: { target, width, height, dx, dy, z }. width === null — элемент выбран, размер ещё нет.
  // z — z-index плеера; null — поверх всего.
  let record = null;
  let found = null; // { target, media }
  let shown = null; // фактический box на странице
  let editing = false;

  const videoFrames = new WeakSet(); // contentWindow фреймов, сообщивших о видео
  const hasVideo = (iframe) => Boolean(iframe.contentWindow) && videoFrames.has(iframe.contentWindow);

  // Storage не сохраняет порядок ключей, поэтому сравниваем по полям.
  const sameRecord = (a, b) => a === b || Boolean(a && b)
    && ['width', 'height', 'dx', 'dy'].every((k) => a[k] === b[k]) && (a.z ?? null) === (b.z ?? null)
    && a.target.mode === b.target.mode && a.target.selector === b.target.selector;

  const isAlive = (f) => Boolean(f) && f.target.isConnected && f.media.isConnected && f.target.offsetWidth > 0;

  function pathOf(media) {
    const path = [];
    for (let el = media; el; el = finder.flatParent(el)) path.push(el);
    return path;
  }

  /** Сайт переставил видео внутри страницы: обернул в плеер или перенёс в другой блок. */
  function isMoved(f) {
    const path = pathOf(f.media);
    return path.length !== f.path.length || path.some((el, i) => el !== f.path[i]);
  }

  function locate() {
    if (isAlive(found)) return found;
    found = null;
    const spec = record?.target ?? AUTO;
    if (spec.mode === 'picked') {
      const target = selector.query(spec.selector);
      if (target) found = { target, media: finder.findFill(target) };
    } else {
      const media = finder.findMedia(document, hasVideo, observeRoot);
      if (media) found = { target: finder.findPlayer(media), media };
    }
    if (found) found.path = pathOf(found.media);
    return found;
  }

  function currentBox() {
    if (shown) return shown;
    return locate() && { ...resizer.layoutSize(found.target), dx: 0, dy: 0 };
  }

  function show(box, z = record?.z ?? null) {
    shown = resizer.apply(found.target, found.media, box, z ?? undefined);
    watchParent(found.target);
  }

  function refresh() {
    if (document.fullscreenElement) return;
    if (!record?.width) return;
    if (!locate()) {
      resizer.clear();
      shown = null;
      return;
    }
    show(record);
  }

  function check() {
    if (!record?.width || editing || document.fullscreenElement || document.hidden) return;
    if (found && isMoved(found)) relayout();
    else if (!resizer.isIntact()) refresh();
  }

  function forgetTarget() {
    resizer.clear();
    found = null;
    shown = null;
  }

  /** Найти плеер заново по исходной вёрстке и применить размер. */
  function relayout() {
    if (!record?.width || editing || document.fullscreenElement) return;
    forgetTarget();
    refresh();
  }

  async function save(next) {
    record = next;
    try {
      if (next) await chrome.storage.local.set({ [KEY]: next });
      else await chrome.storage.local.remove(KEY);
    } catch (e) {
      // Расширение обновили, а вкладку не перезагрузили: сохранять уже некуда.
      console.warn('ResizeAnyVideo: не удалось сохранить размер, перезагрузите страницу', e);
    }
  }

  const commit = (z = record?.z ?? null) => shown && save({ target: record?.target ?? AUTO, ...shown, z });

  async function reset() {
    overlay.close();
    forgetTarget();
    await save(null);
    window.dispatchEvent(new Event('resize'));
  }

  function openFrame() {
    if (!relocate()) return false;
    overlay.open({
      getTarget: () => (isAlive(found) ? found.target : null),
      getBox: currentBox,
      onChange: (box) => {
        editing = true;
        if (locate()) show(box);
      },
      onCommit: () => {
        editing = false;
        commit();
      },
      onReset: reset,
    });
    const r = found.target.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) found.target.scrollIntoView({ block: 'center' });
    return true;
  }

  function pick() {
    overlay.close();
    picker.start(async (el) => {
      const path = selector.build(el);
      forgetTarget();
      await save({
        target: { mode: 'picked', selector: path }, width: null, height: null, dx: 0, dy: 0, z: record?.z ?? null,
      });
      // Если элемент выбран, берём именно его, а не первое совпадение селектора.
      const media = finder.findFill(el);
      found = { target: el, media, path: pathOf(media) };
      openFrame();
    });
  }

  /** Пока размер не применён, ищем заново: на странице могло появиться видео крупнее. */
  function relocate() {
    if (!shown && record?.target.mode !== 'picked') found = null;
    return locate();
  }

  function status() {
    const target = relocate()?.target;
    const size = target && resizer.layoutSize(target);
    return {
      host,
      found: Boolean(target),
      picked: record?.target.mode === 'picked',
      saved: Boolean(record),
      width: size ? Math.round(size.width) : null,
      height: size ? Math.round(size.height) : null,
      z: record?.z ?? null,
    };
  }

  const commands = {
    status,
    async setSize({ size, keepRatio, z = record?.z ?? null }) {
      const box = currentBox();
      if (box) {
        z = Number.isInteger(z) ? Math.max(0, Math.min(z, resizer.Z)) : null;
        show(geometry.setSize(box, size, keepRatio), z);
        await commit(z);
      }
      return status();
    },
    frame: () => openFrame(),
    pick: () => {
      pick();
      return true;
    },
    async reset() {
      await reset();
      return status();
    },
  };

  // --- Наблюдение за страницей ---
  let pending = 0;
  const scheduleCheck = () => {
    pending ||= setTimeout(() => {
      pending = 0;
      check();
    }, 300);
  };
  const observer = new MutationObserver(scheduleCheck);
  const observed = new WeakSet();
  function observeRoot(root) {
    if (observed.has(root)) return;
    observed.add(root);
    observer.observe(root, { childList: true, subtree: true });
  }

  // Сайт поменял ширину колонки (например, режим кинотеатра) — исходный размер надо перемерить.
  let watched = null;
  let parentWidth = 0;
  const parentObserver = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (Math.abs(width - parentWidth) < 2) return;
    parentWidth = width;
    if (!editing) refresh();
  });
  function watchParent(target) {
    const parent = finder.flatParent(target);
    if (parent === watched) return;
    parentObserver.disconnect();
    watched = parent;
    if (!parent) return;
    parentWidth = parent.getBoundingClientRect().width;
    parentObserver.observe(parent);
  }

  window.addEventListener('message', (e) => {
    if (e.data?.rav !== 'has-video' || !e.source || e.source === window) return;
    videoFrames.add(e.source);
    scheduleCheck();
  });
  window.addEventListener('resize', (e) => {
    if (e.isTrusted && !editing) refresh();
  });
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) resizer.clear();
    else refresh();
  });
  document.addEventListener('loadedmetadata', (e) => {
    if (!editing && (!shown || e.target === found?.media)) relayout();
  }, true);
  // Ранний размер применён до стилей и скриптов сайта, поэтому плеер ищем ещё раз.
  document.addEventListener('DOMContentLoaded', relayout);
  window.addEventListener('load', relayout);

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    const command = commands[message?.rav];
    if (!command) return false;
    Promise.resolve(command(message)).then(reply);
    return true;
  });

  // Настройку могли изменить в другой вкладке того же домена.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[KEY]) return;
    const next = changes[KEY].newValue ?? null;
    if (sameRecord(next, record)) return;
    record = next;
    forgetTarget();
    refresh();
  });

  chrome.storage.local.get(KEY).then((data) => {
    record ??= data[KEY] ?? null;
    refresh();
  });
  observeRoot(document);
  // Страховка на случай изменений, которых MutationObserver не видит (shadow DOM, display).
  setInterval(check, 2000);
})();
