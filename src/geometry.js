// Чистые функции расчёта размеров. Box = { width, height, dx, dy }, где dx/dy —
// смещение относительно исходного места элемента на странице.
(() => {
  const MIN_WIDTH = 120;
  const MIN_HEIGHT = 80;

  const roundBox = (b) => ({
    width: Math.round(b.width),
    height: Math.round(b.height),
    dx: Math.round(b.dx) || 0,
    dy: Math.round(b.dy) || 0,
  });

  function clampSize(width, height, ratio) {
    if (!ratio) return { width: Math.max(MIN_WIDTH, width), height: Math.max(MIN_HEIGHT, height) };
    const w = Math.max(width, MIN_WIDTH, MIN_HEIGHT * ratio);
    return { width: w, height: w / ratio };
  }

  /** Новый box после перетаскивания ручки (n, s, e, w и их сочетания) на mx, my. */
  function resizeByHandle(start, handle, mx, my, keepRatio) {
    const west = handle.includes('w');
    const north = handle.includes('n');
    const horizontal = west || handle.includes('e');
    const vertical = north || handle.includes('s');
    const ratio = start.width / start.height;

    let width = start.width + (horizontal ? (west ? -mx : mx) : 0);
    let height = start.height + (vertical ? (north ? -my : my) : 0);
    if (keepRatio) {
      // У угла ведёт та сторона, которую потянули сильнее.
      const byHeight = vertical && (!horizontal
        || Math.abs(height / start.height - 1) > Math.abs(width / start.width - 1));
      if (byHeight) width = height * ratio;
    }
    const size = clampSize(width, height, keepRatio ? ratio : 0);
    return roundBox({
      ...size,
      dx: start.dx + (west ? start.width - size.width : 0),
      dy: start.dy + (north ? start.height - size.height : 0),
    });
  }

  /** Новый box после перетаскивания всего плеера на mx, my. */
  const moveBox = (start, mx, my) => roundBox({ ...start, dx: start.dx + mx, dy: start.dy + my });

  /** Задать ширину и/или высоту числом. */
  function setSize(box, { width, height }, keepRatio) {
    const ratio = box.width / box.height;
    if (keepRatio && width === undefined) width = height * ratio;
    const size = clampSize(width ?? box.width, height ?? box.height, keepRatio ? ratio : 0);
    return roundBox({ ...size, dx: box.dx, dy: box.dy });
  }

  /**
   * Вписать по ширине окна и не выпустить за верх страницы.
   * left и top — исходные границы элемента в координатах документа.
   */
  function fitToViewport(box, left, viewportWidth, top = Infinity) {
    const scale = Math.min(1, viewportWidth / box.width);
    const width = box.width * scale;
    const maxDx = viewportWidth - width - left;
    const dx = Math.max(Math.min(box.dx, maxDx), -left);
    const dy = Math.max(box.dy, Math.min(0, -top));
    return roundBox({ width, height: box.height * scale, dx, dy });
  }

  const api = { MIN_WIDTH, MIN_HEIGHT, resizeByHandle, moveBox, setSize, fitToViewport };
  (globalThis.RAV ??= {}).geometry = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
