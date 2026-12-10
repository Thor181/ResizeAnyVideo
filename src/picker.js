// Режим выбора элемента мышью, как в инспекторе.
(() => {
  const CSS_TEXT = `
    :host { all: initial; }
    .layer { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; font: 13px/1.3 system-ui, sans-serif; }
    .box { position: absolute; box-sizing: border-box; border: 2px solid #f59e0b; background: #f59e0b33; }
    .label { position: absolute; padding: 3px 7px; border-radius: 4px; background: #f59e0b; color: #111; white-space: nowrap; }
    .hint { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); padding: 8px 14px; border-radius: 8px;
      background: #111827; color: #fff; box-shadow: 0 2px 12px #0008; white-space: nowrap; }
  `;
  const BLOCKED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu'];
  const { flatParent, isPageRoot, shadowOf } = RAV.finder;

  let stop = null;

  function start(onPick) {
    stop?.();
    const { host, layer } = RAV.overlay.createLayer(CSS_TEXT);
    const box = RAV.overlay.add(layer, 'div', 'box');
    const label = RAV.overlay.add(layer, 'div', 'label');
    RAV.overlay.add(layer, 'div', 'hint', 'Клик — выбрать · ↑ ↓ — внешний / внутренний элемент · Esc — отмена');
    box.hidden = label.hidden = true;
    let current = null;
    let hovered = null; // под курсором; current может быть выше или ниже него
    let deeper = []; // куда возвращаться по ↓

    function elementAt(x, y) {
      layer.style.pointerEvents = 'none';
      let el = document.elementFromPoint(x, y);
      for (let shadow = el && shadowOf(el); shadow; shadow = shadowOf(el)) {
        const inner = shadow.elementFromPoint(x, y);
        if (!inner || inner === el || !shadow.contains(inner)) break;
        el = inner;
      }
      layer.style.pointerEvents = '';
      // Внутренности SVG размера в вёрстке не имеют — берём HTML-элемент вокруг.
      while (el && !(el instanceof HTMLElement)) el = flatParent(el);
      return isPageRoot(el) ? null : el;
    }

    function show(el) {
      current = el;
      box.hidden = label.hidden = !el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      Object.assign(box.style, {
        left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      });
      label.textContent = `${el.localName}${el.id ? `#${el.id}` : ''} · ${Math.round(r.width)} × ${Math.round(r.height)}`;
      label.style.left = `${Math.max(4, r.left)}px`;
      label.style.top = `${Math.max(4, r.top - 26)}px`;
    }

    const swallow = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onMove = (e) => {
      const el = elementAt(e.clientX, e.clientY);
      if (el === hovered) return; // иначе дрожание мыши сбросит выбор, сделанный стрелками
      hovered = el;
      deeper = [];
      show(el);
    };
    const onPointer = (e) => {
      swallow(e);
      if (e.type !== 'click') return;
      const el = current ?? elementAt(e.clientX, e.clientY);
      if (!el) return;
      stop();
      onPick(el);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        swallow(e);
        stop();
      } else if (e.key === 'ArrowUp') {
        swallow(e);
        const parent = current && flatParent(current);
        if (isPageRoot(parent)) return;
        deeper.push(current);
        show(parent);
      } else if (e.key === 'ArrowDown') {
        swallow(e);
        const child = deeper.pop() ?? current?.firstElementChild;
        if (child) show(child);
      }
    };
    const onScroll = () => show(current);

    for (const type of BLOCKED) window.addEventListener(type, onPointer, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.focus();

    stop = () => {
      for (const type of BLOCKED) window.removeEventListener(type, onPointer, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      host.remove();
      stop = null;
    };
  }

  (globalThis.RAV ??= {}).picker = { start, stop: () => stop?.() };
})();
