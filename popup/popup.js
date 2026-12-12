const $ = (id) => document.getElementById(id);
let tabId;
let ratio = 1;

const send = (rav, extra = {}) => chrome.tabs.sendMessage(tabId, { rav, ...extra }, { frameId: 0 });

function render(s) {
  $('host').textContent = s.host;
  if (s.found) {
    $('status').textContent = `${s.picked ? 'Выбранный элемент' : 'Видео найдено'}: ${s.width} × ${s.height}`;
    $('width').value = s.width;
    $('height').value = s.height;
    $('z').value = s.z ?? '';
    ratio = s.width / s.height;
  } else {
    $('status').textContent = s.picked
      ? 'Выбранного элемента нет на этой странице. Выберите другой или сбросьте настройку.'
      : 'Видео не найдено. Выберите на странице элемент, размер которого нужно изменить.';
  }
  $('size').hidden = !s.found;
  $('frame').hidden = !s.found;
  $('reset').hidden = !s.saved;
  $('frame').classList.toggle('primary', s.found);
  $('pick').classList.toggle('primary', !s.found);
  $('actions').hidden = false;
}

function showUnavailable() {
  $('status').textContent = 'Здесь расширение не работает. Если это обычный сайт, перезагрузите страницу.';
  $('size').hidden = true;
  $('actions').hidden = true;
}

/** Выполнить действие; если страница не отвечает, сказать об этом. */
const guarded = (action) => async (event) => {
  event?.preventDefault();
  try {
    await action(event);
  } catch {
    showUnavailable();
  }
};

$('width').addEventListener('input', () => {
  if ($('ratio').checked && $('width').value) $('height').value = Math.round($('width').value / ratio);
});
$('height').addEventListener('input', () => {
  if ($('ratio').checked && $('height').value) $('width').value = Math.round($('height').value * ratio);
});
$('ratio').addEventListener('change', () => {
  if ($('ratio').checked && $('width').value && $('height').value) ratio = $('width').value / $('height').value;
});
$('size').addEventListener('submit', guarded(async () => {
  // Поля уже пересчитаны по пропорции, поэтому размер передаём как есть.
  const size = { width: Number($('width').value), height: Number($('height').value) };
  const z = $('z').value === '' ? null : Number($('z').value);
  render(await send('setSize', { size, keepRatio: false, z }));
}));
$('frame').addEventListener('click', guarded(async () => {
  await send('frame');
  window.close();
}));
$('pick').addEventListener('click', guarded(async () => {
  await send('pick');
  window.close();
}));
$('reset').addEventListener('click', guarded(async () => render(await send('reset'))));

guarded(async () => {
  // ?tab= нужен тестам: popup в обычной вкладке сам был бы активной.
  const fromUrl = Number(new URLSearchParams(location.search).get('tab'));
  tabId = fromUrl || (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id;
  render(await send('status'));
})();
