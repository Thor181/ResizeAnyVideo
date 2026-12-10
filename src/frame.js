// Работает во вложенных фреймах: сообщает родителю, что внутри есть видео.
// Размер меняет верхний фрейм — у самого <iframe>.
(() => {
  if (window === window.top) return;
  let reported = false;

  function report() {
    if (reported) return;
    reported = true;
    observer.disconnect();
    clearInterval(timer);
    window.parent.postMessage({ rav: 'has-video' }, '*');
  }

  function scan() {
    if (RAV.finder.deepQuery(document, 'video').some(RAV.finder.isBigEnough)) report();
  }

  let pending = 0;
  const observer = new MutationObserver(() => {
    pending ||= setTimeout(() => {
      pending = 0;
      if (!reported) scan();
    }, 300);
  });
  // Размер видео и shadow DOM меняются без мутаций документа, поэтому первое время проверяем по таймеру.
  let checks = 0;
  const timer = setInterval(() => {
    scan();
    if (++checks >= 15) clearInterval(timer);
  }, 1000);

  window.addEventListener('message', (e) => {
    if (e.data?.rav !== 'has-video' || e.source === window) return;
    const fromChild = RAV.finder.deepQuery(document, 'iframe').some((f) => f.contentWindow === e.source);
    if (fromChild) report();
  });
  // Событие медиа не всплывает, но доступно на фазе погружения.
  document.addEventListener('play', scan, true);
  document.addEventListener('loadedmetadata', scan, true);
  observer.observe(document, { childList: true, subtree: true });
  scan();
})();
