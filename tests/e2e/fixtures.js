// Страницы-образцы. #after и #side — соседи, которые не должны сдвигаться.
const page = (body, css = '') => `<!doctype html><meta charset="utf-8"><title>fixture</title>
<style>body{margin:20px;font:16px sans-serif}#after{background:#fde68a;height:300px}${css}</style>
${body}<div id="after">Текст после видео</div><div style="height:1500px"></div><script src="/base.js"></script>`;

module.exports = {
  '/simple': page('<video style="width:480px;height:270px"></video>'),
  '/player': page(`<div id="player"><video></video><div id="controls">controls</div></div>`,
    '#player{position:relative;width:480px;height:270px}#player video{width:480px;height:270px;display:block}#controls{position:absolute;left:0;right:0;bottom:0;height:40px;background:#000a;color:#fff}'),
  '/flowbar': page(`<div id="player"><video></video><div id="controls">controls</div></div>`,
    '#player{width:480px}#player video{width:480px;height:270px;display:block}#controls{height:36px;background:#333;color:#fff}'),
  '/ratio': page('<div id="col"><div id="player"><video></video></div></div>',
    '#col{width:480px}#player{position:relative;height:0;padding-top:56.25%}#player video{position:absolute;inset:0;width:100%;height:100%}'),
  '/flex': page('<div id="row"><div id="player"><video></video></div><div id="side">Боковая колонка</div></div>',
    '#row{display:flex;gap:10px;width:800px}#player{flex:1;height:270px}#player video{width:100%;height:100%}#side{width:300px;background:#bfdbfe;position:relative;z-index:5}'),
  '/clipped': page('<div id="clip"><div id="inner"><div id="player"><video></video></div></div></div>',
    '#clip{overflow:hidden;width:480px;height:270px;border-radius:12px}#inner{transform:translateZ(0)}#player{width:480px;height:270px}#player video{width:100%;height:100%}#after{position:relative;z-index:2}'),
  '/transition': page('<div id="player"><video></video></div>',
    '#player{width:480px;height:270px;transition:all .5s}#player video{width:100%;height:100%;transition:all .5s}'),
  '/centered': page('<div id="player"><video></video></div>',
    '#player{width:480px;height:270px;margin:0 auto}#player video{width:100%;height:100%}'),
  '/important': page('<div id="player"><video></video></div>',
    '#player{width:480px!important;height:270px!important;max-width:480px!important}#player video{width:100%!important;height:100%!important}'),
  '/shadow': page(`<x-player></x-player><script>
    customElements.define('x-player', class extends HTMLElement { constructor(){ super();
      const s=this.attachShadow({mode:'closed'}); s.innerHTML='<style>:host{display:block;width:480px;height:270px}video{width:100%;height:100%}</style><video></video>'; window.shadowVideo=s.querySelector('video'); } });
    </script>`),
  '/iframe': page('<div id="wrap"><iframe src="http://other.test:PORT/embed" allow="autoplay"></iframe></div>',
    '#wrap{width:480px;height:270px}iframe{width:480px;height:270px;border:0;display:block}'),
  '/embed': '<!doctype html><style>html,body{margin:0;height:100%}video{width:100%;height:100%;display:block}</style><video></video><script src="/base.js"></script>',
  '/late': page(`<div id="slot"></div><script>setTimeout(()=>{slot.innerHTML='<video style="width:480px;height:270px"></video>';feed(slot.firstChild)},1200)</script>`),
  '/none': page('<main><div class="stage"><canvas width="400" height="200" style="background:#7c3aed"></canvas></div></main><script>window.clicks=0;addEventListener("click",()=>clicks++)</script>',
    '.stage{width:400px;height:200px}canvas{display:block;width:100%;height:100%}'),
  // Скрипт сайта оборачивает <video> в плеер уже после загрузки, как Plyr и video.js.
  '/wrapped': page(`<video class="v"></video><script>setTimeout(()=>{const v=document.querySelector('video');const p=document.createElement('div');p.id='player';v.replaceWith(p);p.append(v);p.insertAdjacentHTML('beforeend','<div id="controls">controls</div>')},900)</script>`,
    '.v{width:480px;height:270px;display:block}#player{position:relative;width:480px;height:270px}#controls{position:absolute;left:0;right:0;bottom:0;height:40px;background:#000a;color:#fff}'),
  '/rerender': page('<div id="slot"><video style="width:480px;height:270px"></video></div>'),
};
