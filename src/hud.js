import { t } from './i18n.js';

const GUN = {
  garand: { idle: 'art/garand_idle.png', fire: 'art/garand_fire.png', reload: 'art/garand_reload.png' },
  thompson: { idle: 'art/thompson_idle.png', fire: 'art/thompson_fire.png', reload: 'art/thompson_idle.png' },
  grenade: { idle: 'art/grenade_hand.png', fire: 'art/grenade_hand.png', reload: 'art/grenade_hand.png' },
};

export function createHud(gunEl, hudCanvas, overlay) {
  const hctx = hudCanvas.getContext('2d');
  const octx = overlay.getContext('2d');
  hudCanvas.width = 320;
  hudCanvas.height = 32;
  overlay.width = 320;
  overlay.height = 200;
  const bar = new Image();
  bar.src = 'art/FEBBAR.png';
  const face = new Image();
  face.src = 'art/HUDFACE.png';

  let gunName = 'garand';
  let pose = 'idle';

  function setGun(name, nextPose) {
    gunName = name;
    pose = nextPose || 'idle';
    const src = GUN[gunName][pose] || GUN[gunName].idle;
    if (!gunEl.src.endsWith(src) && gunEl.getAttribute('src') !== src) gunEl.src = src;
  }

  function drawHud(state) {
    hctx.imageSmoothingEnabled = false;
    hctx.clearRect(0, 0, 320, 32);
    if (bar.complete && bar.naturalWidth) hctx.drawImage(bar, 0, 0, 320, 32);
    else {
      hctx.fillStyle = '#6a6d66';
      hctx.fillRect(0, 0, 320, 32);
    }
    hctx.fillStyle = '#1c1a16';
    hctx.fillRect(3, 2, 30, 28);
    if (face.complete && face.naturalWidth) hctx.drawImage(face, 4, 2, 28, 28);
    if (state.hp < 40) {
      hctx.fillStyle = 'rgba(140, 20, 16, 0.45)';
      hctx.fillRect(4, 2, 28, 28);
    }
    const cols = [78, 148, 218, 288];
    const labels = [t('vida'), t('municao'), t('hora'), t('granadas')];
    const values = [
      `${Math.max(0, Math.ceil(state.hp))}%`,
      state.ammo,
      state.clock,
      String(state.grenades),
    ];
    const colors = ['#d4c45a', '#d4c45a', '#d4c45a', '#7dce63'];
    if (state.hp < 40) colors[0] = '#e23b32';
    hctx.textAlign = 'center';
    hctx.font = '7px monospace';
    for (let i = 0; i < 4; i++) {
      hctx.fillStyle = '#241c12';
      hctx.fillText(labels[i], cols[i] + 1, 12);
      hctx.fillStyle = '#efe6c8';
      hctx.fillText(labels[i], cols[i], 11);
      hctx.font = 'bold 11px monospace';
      hctx.fillStyle = '#1a120c';
      hctx.fillText(values[i], cols[i] + 1, 25);
      hctx.fillStyle = colors[i];
      hctx.fillText(values[i], cols[i], 24);
      hctx.font = '7px monospace';
    }
  }

  function drawOverlay(state) {
    octx.clearRect(0, 0, 320, 200);
    octx.imageSmoothingEnabled = false;
    octx.textAlign = 'left';
    octx.font = '8px monospace';
    octx.fillStyle = '#1a140c';
    octx.fillText(state.head, 9, 13);
    octx.fillStyle = '#f2e7b0';
    octx.fillText(state.head, 8, 12);
    state.lines.forEach((line, i) => {
      const y = 24 + i * 10;
      octx.fillStyle = '#1a140c';
      octx.fillText(line.text, 9, y + 1);
      octx.fillStyle = line.done ? '#b7c49a' : '#f4f0dc';
      octx.fillText(line.text, 8, y);
    });
    if (state.mg) {
      octx.fillStyle = '#1a140c';
      octx.fillText(state.mg, 9, 68);
      octx.fillStyle = state.mgHot ? '#e05038' : '#e6c15a';
      octx.fillText(state.mg, 8, 67);
    }
    if (state.subtitle) {
      octx.textAlign = 'center';
      const w = Math.min(300, state.subtitle.length * 5 + 12);
      octx.fillStyle = 'rgba(8,10,12,0.72)';
      octx.fillRect(160 - w / 2, 156, w, 14);
      octx.fillStyle = '#f3eccf';
      octx.fillText(state.subtitle, 160, 166);
      octx.textAlign = 'left';
    }
    if (state.aim) {
      octx.textAlign = 'center';
      octx.fillStyle = '#1a140c';
      octx.fillText(state.aim, 161, 121);
      octx.fillStyle = '#f4f0dc';
      octx.fillText(state.aim, 160, 120);
    }
    // Crosshair.
    octx.fillStyle = '#f4f7f2';
    octx.fillRect(158, 99, 4, 1);
    octx.fillRect(158, 102, 4, 1);
    octx.fillRect(156, 100, 1, 2);
    octx.fillRect(163, 100, 1, 2);
    if (state.pain > 0) {
      octx.fillStyle = `rgba(120, 16, 12, ${Math.min(0.45, state.pain)})`;
      octx.fillRect(0, 0, 320, 200);
    }
  }

  return { setGun, drawHud, drawOverlay };
}
