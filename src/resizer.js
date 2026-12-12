// Применяет размер к плееру так, чтобы место в вёрстке осталось прежним.
// Элементы помечаются атрибутами, а правила лежат в <style>: стили сайта не меняются.
(() => {
  const Z = 2147483000;
  const ATTRS = ['data-rav-target', 'data-rav-fill', 'data-rav-unclip', 'data-rav-raise', 'data-rav-measure'];
  // :not(#…) поднимает специфичность выше !important-правил сайта, в том числе с id.
  const sel = (attr, value) => `[${attr}${value === undefined ? '' : `="${value}"`}]:not(#rav#rav#rav#rav)`;
  const rule = (selector, decls) => `${selector}{${
    Object.entries(decls).map(([k, v]) => `${k}:${v} !important`).join(';')}}`;
  const px = (v) => parseFloat(v) || 0;
  const { flatParent } = RAV.finder;

  const marked = new Set();
  const styles = new Map(); // корень (document или shadow root) → <style>
  let active = null; // { target, media }

  function mark(el, attr, value = '') {
    el.setAttribute(attr, value);
    marked.add(el);
  }

  function writeCss(css) {
    const roots = new Set([...marked].map((el) => el.getRootNode()));
    for (const [root, style] of styles) {
      if (!roots.has(root)) {
        style.remove();
        styles.delete(root);
      }
    }
    for (const root of roots) {
      let style = styles.get(root);
      if (!style?.isConnected) {
        style = document.createElement('style');
        (root.head ?? root.documentElement ?? root).append(style);
        styles.set(root, style);
      }
      if (style.textContent !== css) style.textContent = css;
    }
  }

  /** Снять всё. Переходы глушим, иначе transition сайта исказит следующее измерение. */
  function clear() {
    if (!marked.size) return;
    const els = [...marked];
    for (const el of els) el.setAttribute('data-rav-measure', '');
    writeCss(rule(sel('data-rav-measure'), { transition: 'none' }));
    for (const el of els) {
      for (const attr of ATTRS) if (attr !== 'data-rav-measure') el.removeAttribute(attr);
    }
    for (const el of els) if (el.isConnected) el.getBoundingClientRect();
    for (const el of els) el.removeAttribute('data-rav-measure');
    for (const style of styles.values()) style.remove();
    styles.clear();
    marked.clear();
    active = null;
  }

  function layoutSize(el) {
    const r = el.getBoundingClientRect();
    return { width: el.offsetWidth || r.width, height: el.offsetHeight || r.height };
  }

  /** Обёртки между плеером и видео: сколько места занимают соседи (панель кнопок под видео). */
  function measureFill(target, media) {
    const chain = [];
    for (let el = media; el && el !== target; el = flatParent(el)) {
      const cs = getComputedStyle(el);
      if (cs.display === 'contents') continue;
      const parent = flatParent(el);
      const pcs = getComputedStyle(parent);
      const inFlow = cs.position === 'static' || cs.position === 'relative';
      const size = layoutSize(el);
      const spareW = parent.clientWidth - px(pcs.paddingLeft) - px(pcs.paddingRight) - size.width;
      const spareH = parent.clientHeight - px(pcs.paddingTop) - px(pcs.paddingBottom) - size.height;
      // Процентный padding — приём для пропорций, а не отступ: он исчезнет вместе с высотой.
      chain.push({
        el,
        inline: cs.display === 'inline' && el !== media,
        positioned: cs.position !== 'static',
        absolute: !inFlow,
        extraW: inFlow && hasFlowSiblings(el, parent) ? Math.max(0, spareW) : 0,
        extraH: inFlow && hasFlowSiblings(el, parent) ? Math.max(0, spareH) : 0,
      });
    }
    return chain;
  }

  function hasFlowSiblings(el, parent) {
    return [...parent.children].some((c) => c !== el && c.offsetHeight > 0
      && !['absolute', 'fixed'].includes(getComputedStyle(c).position));
  }

  function fillRule(index, item, isMedia) {
    const size = (extra) => (extra > 0 ? `calc(100% - ${extra}px)` : '100%');
    return rule(sel('data-rav-fill', index), {
      width: size(item.extraW),
      height: size(item.extraH),
      'min-width': 0,
      'min-height': 0,
      'max-width': 'none',
      'max-height': 'none',
      'box-sizing': 'border-box',
      'aspect-ratio': 'auto',
      transition: 'none',
      ...(item.absolute ? { margin: 0 } : {}),
      ...(item.positioned ? { left: 0, top: 0, transform: 'none' } : {}),
      ...(item.inline ? { display: 'block' } : {}),
      ...(isMedia ? { 'object-fit': 'contain' } : { padding: 0 }),
    });
  }

  const clips = (cs) => /hidden|clip/.test(`${cs.overflowX} ${cs.overflowY}`)
    && !/auto|scroll/.test(`${cs.overflowX} ${cs.overflowY}`);

  function makesStackingContext(cs, parentDisplay) {
    const positioned = cs.position !== 'static';
    const flexItem = /flex|grid/.test(parentDisplay);
    return (cs.zIndex !== 'auto' && (positioned || flexItem))
      || cs.position === 'fixed' || cs.position === 'sticky'
      || cs.opacity !== '1' || cs.transform !== 'none' || cs.filter !== 'none'
      || cs.translate !== 'none' || cs.scale !== 'none' || cs.rotate !== 'none'
      || cs.perspective !== 'none' || cs.clipPath !== 'none'
      || (cs.backdropFilter ?? 'none') !== 'none'
      || cs.isolation === 'isolate' || cs.mixBlendMode !== 'normal'
      || /transform|opacity|filter|perspective|z-index/.test(cs.willChange)
      || /paint|layout|strict|content/.test(cs.contain)
      || (cs.containerType ?? 'normal') !== 'normal';
  }

  /** Не дать предкам обрезать или перекрыть увеличенный плеер. */
  function freeAncestors(target) {
    for (let el = flatParent(target); !RAV.finder.isPageRoot(el); el = flatParent(el)) {
      const cs = getComputedStyle(el);
      if (cs.display === 'contents') continue;
      const parent = flatParent(el);
      const paintContained = /paint|content|strict/.test(cs.contain);
      const unclip = clips(cs) || paintContained || cs.clipPath !== 'none';
      const raise = makesStackingContext(cs, parent ? getComputedStyle(parent).display : '');
      if (unclip) {
        const a = el.getBoundingClientRect();
        const b = target.getBoundingClientRect();
        const sticksOut = b.left < a.left - 1 || b.top < a.top - 1
          || b.right > a.right + 1 || b.bottom > a.bottom + 1;
        // flow-root сохраняет то, что overflow: hidden делал с float и margin.
        if (sticksOut) mark(el, 'data-rav-unclip', cs.display === 'block' ? 'block' : 'other');
      }
      if (raise) mark(el, 'data-rav-raise', cs.position === 'static' ? 'static' : 'positioned');
    }
  }

  const UNCLIP = {
    overflow: 'visible', contain: 'none', 'clip-path': 'none', 'min-width': 0, 'min-height': 0,
  };
  const ancestorCss = (z) => [
    rule(sel('data-rav-unclip', 'block'), { ...UNCLIP, display: 'flow-root' }),
    rule(sel('data-rav-unclip', 'other'), UNCLIP),
    rule(sel('data-rav-raise', 'positioned'), { 'z-index': z }),
    rule(sel('data-rav-raise', 'static'), { 'z-index': z, position: 'relative' }),
  ].join('\n');

  /** Верхняя граница без учёта прокрутки: и страницы, и блоков вокруг плеера. */
  function layoutTop(target) {
    let top = target.getBoundingClientRect().top;
    for (let el = flatParent(target); el; el = flatParent(el)) top += el.scrollTop;
    return top;
  }

  /**
   * Применить box к target. z — z-index плеера и поднятых предков (по умолчанию поверх всего).
   * Возвращает фактический box (он мог быть вписан в окно).
   */
  function apply(target, media, box, z = Z) {
    clear();
    const natural = layoutSize(target);
    if (!natural.width || !natural.height) return null;

    const cs = getComputedStyle(target);
    const left = target.getBoundingClientRect().left + window.scrollX;
    const fit = RAV.geometry.fitToViewport(box, left, document.documentElement.clientWidth, layoutTop(target));
    const chain = measureFill(target, media);
    const margin = [
      px(cs.marginTop),
      px(cs.marginRight) + natural.width - fit.width,
      px(cs.marginBottom) + natural.height - fit.height,
      px(cs.marginLeft),
    ].map((v) => `${v}px`).join(' ');
    const replaced = target.matches('video, iframe, canvas, embed, object, img');

    const css = [
      rule(sel('data-rav-target'), {
        width: `${fit.width}px`,
        height: `${fit.height}px`,
        'min-width': 0,
        'min-height': 0,
        'max-width': 'none',
        'max-height': 'none',
        'box-sizing': 'border-box',
        'aspect-ratio': 'auto',
        flex: 'none',
        margin,
        translate: `${fit.dx}px ${fit.dy}px`,
        'z-index': z,
        transition: 'none',
        ...(cs.position === 'static' ? { position: 'relative', inset: 'auto' } : {}),
        ...(cs.display === 'inline' && !replaced ? { display: 'inline-block' } : {}),
        ...(target.localName === 'video' ? { 'object-fit': 'contain' } : {}),
        ...(px(cs.paddingTop) + px(cs.paddingBottom) > natural.height * 0.3 ? { padding: 0 } : {}),
      }),
      ...chain.map((item, i) => fillRule(i, item, item.el === media)),
      ancestorCss(z),
    ].join('\n');

    mark(target, 'data-rav-target');
    chain.forEach((item, i) => mark(item.el, 'data-rav-fill', String(i)));
    writeCss(css);
    freeAncestors(target);
    writeCss(css); // предки могли оказаться в других корнях
    active = { target, media };

    // JS-плееры пересчитывают кнопки по resize. Свой обработчик такие события пропускает.
    window.dispatchEvent(new Event('resize'));
    return fit;
  }

  /** Жив ли применённый размер: SPA могли пересоздать плеер или вычистить <head>. */
  function isIntact() {
    return Boolean(active)
      && active.target.isConnected && active.media.isConnected
      && active.target.hasAttribute('data-rav-target')
      && [...styles.values()].every((s) => s.isConnected)
      && active.target.offsetWidth > 0;
  }

  RAV.resizer = { Z, apply, clear, isIntact, layoutSize };
})();
