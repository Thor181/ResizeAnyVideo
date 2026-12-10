// Селектор элемента, который переживает перезагрузку страницы.
// Границы shadow DOM записываются как " >>> ".
(() => {
  const SEP = ' >>> ';

  // Идентификаторы вида "player-18273" или ":r1:" меняются от страницы к странице.
  const isStable = (name) => !/\d{3,}|^:|:$/.test(name);

  const isUnique = (root, selector, el) => {
    const found = root.querySelectorAll(selector);
    return found.length === 1 && found[0] === el;
  };

  function ownSelector(el, root) {
    if (el.id && isStable(el.id)) {
      const selector = `#${CSS.escape(el.id)}`;
      if (isUnique(root, selector, el)) return selector;
    }
    const classes = [...el.classList].filter(isStable).slice(0, 4);
    if (classes.length) {
      const selector = el.localName + classes.map((c) => `.${CSS.escape(c)}`).join('');
      if (isUnique(root, selector, el)) return selector;
    }
    return null;
  }

  function nthOfType(el) {
    const tag = CSS.escape(el.localName);
    const same = [...(el.parentNode?.children ?? [])].filter((c) => c.localName === el.localName);
    return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(el) + 1})` : tag;
  }

  function buildInRoot(el, root) {
    const path = [];
    for (let node = el; node; node = node.parentElement) {
      const own = ownSelector(node, root);
      path.unshift(own ?? nthOfType(node));
      if (own) break;
    }
    return path.join(' > ');
  }

  function build(el) {
    const parts = [];
    for (let node = el; node;) {
      const root = node.getRootNode();
      parts.unshift(buildInRoot(node, root));
      node = root instanceof ShadowRoot ? root.host : null;
    }
    return parts.join(SEP);
  }

  function query(selector) {
    let root = document;
    let el = null;
    try {
      for (const part of selector.split(SEP)) {
        el = root?.querySelector(part) ?? null;
        if (!el) return null;
        root = RAV.finder.shadowOf(el);
      }
    } catch {
      return null;
    }
    return el;
  }

  (globalThis.RAV ??= {}).selector = { build, query };
})();
