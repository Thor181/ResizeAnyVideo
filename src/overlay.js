// Рамка вокруг плеера: за ручки меняется размер, за середину — положение. Живёт в shadow DOM, чтобы стили сайта на неё не влияли.
(() => {
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const CSS_TEXT = `
    :host { all: initial; }
    .layer { position: fixed; inset: 0; pointer-events: none; font: 13px/1.3 system-ui, sans-serif; }
    .shield { position: absolute; inset: 0; pointer-events: auto; }
    .shield[hidden] { display: none; }
    .frame { position: absolute; border: 2px solid #3b82f6; box-sizing: border-box; box-shadow: 0 0 0 1px #fff8;
      pointer-events: auto; cursor: move; touch-action: none; }
    .handle { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; box-sizing: border-box;
      background: #fff; border: 2px solid #3b82f6; border-radius: 4px; pointer-events: auto; touch-action: none; }
    .bar { position: absolute; display: flex; align-items: center; gap: 6px; padding: 6px; border-radius: 8px;
      background: #111827; color: #fff; box-shadow: 0 2px 12px #0008; pointer-events: auto; white-space: nowrap;
      transform: translateX(-50%); }
    .size { padding: 0 6px; font-variant-numeric: tabular-nums; }
    button { font: inherit; color: #fff; background: #374151; border: 0; border-radius: 5px; padding: 5px 10px; cursor: pointer; }
    button:hover { background: #4b5563; }
    button.primary { background: #2563eb; }
    button.primary:hover { background: #1d4ed8; }
    button:focus-visible { outline: 2px solid #93c5fd; outline-offset: 1px; }
  `;

  /** Слой поверх страницы: { host, layer }. Используется и режимом выбора. */
  function createLayer(css) {
    const host = document.createElement('rav-overlay');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;'
      + 'z-index:2147483647!important;pointer-events:none!important;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    const layer = document.createElement('div');
    layer.className = 'layer';
    shadow.append(style, layer);
    document.documentElement.append(host);
    return { host, layer };
  }

  function add(parent, tag, className, text = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    parent.append(el);
    return el;
  }

  let close = null;

  /**
   * getTarget() — текущий элемент, getBox() — текущий box,
   * onChange(box) — во время перетаскивания, onCommit() — при отпускании.
   */
  function open({ getTarget, getBox, onChange, onCommit, onReset }) {
    close?.();
    const { host, layer } = createLayer(CSS_TEXT);
    // На время перетаскивания закрывает страницу: иначе iframe под курсором забирает мышь.
    const shield = add(layer, 'div', 'shield');
    shield.hidden = true;
    const frame = add(layer, 'div', 'frame');
    frame.addEventListener('pointerdown', (e) => startDrag(e, frame, RAV.geometry.moveBox));
    const bar = add(layer, 'div', 'bar');
    const size = add(bar, 'span', 'size');
    size.title = 'Shift — менять стороны независимо';
    add(bar, 'button', 'primary', 'Готово').addEventListener('click', () => close?.());
    add(bar, 'button', '', 'Сбросить').addEventListener('click', onReset);

    const handles = HANDLES.map((name) => {
      const el = add(layer, 'div', 'handle');
      el.dataset.handle = name;
      el.style.cursor = `${name}-resize`;
      el.addEventListener('pointerdown', (e) => startDrag(e, el, (start, mx, my, ev) => (
        RAV.geometry.resizeByHandle(start, name, mx, my, !ev.shiftKey))));
      return [name, el];
    });

    let endDrag = null;
    /** toBox(start, mx, my, event) — новый box при сдвиге мыши на mx, my. */
    function startDrag(e, el, toBox) {
      const start = getBox();
      if (e.button !== 0 || !start) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      // Координаты документа: во время перетаскивания страница может прокрутиться.
      const x0 = e.clientX + window.scrollX;
      const y0 = e.clientY + window.scrollY;
      shield.hidden = false;
      shield.style.cursor = getComputedStyle(el).cursor;
      let moved = false;
      const move = (ev) => {
        const mx = ev.clientX + window.scrollX - x0;
        const my = ev.clientY + window.scrollY - y0;
        if (!moved && Math.hypot(mx, my) < 2) return;
        moved = true;
        onChange(toBox(start, mx, my, ev));
      };
      const stop = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('lostpointercapture', stop);
        endDrag = null;
        shield.hidden = true;
        if (moved) onCommit();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('lostpointercapture', stop);
      endDrag = stop;
    }

    const clamp = (v, max) => Math.max(10, Math.min(v, max - 10));
    let raf = 0;
    function draw() {
      raf = requestAnimationFrame(draw);
      const target = getTarget();
      const r = target?.getBoundingClientRect();
      const visible = Boolean(r?.width) && !document.fullscreenElement;
      layer.style.display = visible ? '' : 'none';
      if (!visible) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      Object.assign(frame.style, {
        left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      });
      // Если край плеера ушёл за экран, ручка остаётся у границы окна.
      const left = clamp(r.left, vw);
      const right = clamp(r.right, vw);
      const top = clamp(r.top, vh);
      const bottom = clamp(r.bottom, vh);
      for (const [name, el] of handles) {
        const x = name.includes('w') ? left : name.includes('e') ? right : (left + right) / 2;
        const y = name.includes('n') ? top : name.includes('s') ? bottom : (top + bottom) / 2;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      }
      size.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
      bar.style.left = `${Math.max(140, Math.min((left + right) / 2, vw - 140))}px`;
      bar.style.top = `${Math.min(top + 14, vh - 50)}px`;
    }

    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close?.();
    };
    window.addEventListener('keydown', onKey, true);
    close = () => {
      endDrag?.(); // рамку закрыли посреди перетаскивания
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      host.remove();
      close = null;
    };
    draw();
  }

  (globalThis.RAV ??= {}).overlay = {
    open, close: () => close?.(), createLayer, add,
  };
})();
