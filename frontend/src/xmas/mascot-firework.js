import { mascotPoints } from './mascot-points.js';
import { fireworks } from './fireworks.js';

const colors = { '#ff4050': 1, '#55cfff': 2, '#ffe7ad': 5 };

export function mascotFirework() {
  const shell = fireworks();
  let left = false;
  const stride = navigator.deviceMemory <= 2 ? 10 : innerWidth < 768 ? 8 : 6;
  const sparks = [];
  for (let i = 0; i < mascotPoints.length; i += stride) {
    const [x, y, color] = mascotPoints[i];
    sparks.push({
      dx: (x - .5) * 2 * 160 / 175,
      dy: (y - .5) * 2,
      color: colors[color],
      phase: Math.random() * Math.PI * 2,
      delay: 0,
      life: 1.55 + Math.random() * .4,
    });
  }
  return {
    launch() {
      left = !left;
      shell.launchShape(sparks, left);
    },
    draw: shell.draw,
    clear: shell.clear,
    get active() { return shell.active > 0; },
  };
}
