// Живой поток из canvas: настоящие metadata и картинка без файлов видео.
function feed(video) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const g = c.getContext('2d');
  const draw = () => {
    g.fillStyle = '#0f766e'; g.fillRect(0, 0, 640, 360);
    g.fillStyle = '#fff'; g.font = '48px sans-serif'; g.fillText('VIDEO', 240, 190);
  };
  draw(); setInterval(draw, 200);
  video.muted = true;
  video.srcObject = c.captureStream(10);
  video.play().catch(() => {});
}
document.querySelectorAll('video').forEach(feed);
