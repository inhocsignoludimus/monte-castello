import { HELP_ROWS, getLang, loadLang, setLang, t } from './i18n.js';

export function createUI(handlers) {
  loadLang();
  const $ = (id) => document.getElementById(id);
  const title = $('title');
  const hud = $('hud');
  const pauseEl = $('pause');
  const endEl = $('end');
  const help = $('help');
  const touch = {
    moveX: 0,
    moveY: 0,
    fire: false,
    ads: false,
    crouch: false,
    lookDX: 0,
    lookDY: 0,
    jump: false,
    grenade: false,
    reload: false,
  };

  let hitT = 0;
  let painT = 0;
  let flashT = 0;

  function apply() {
    document.documentElement.lang = getLang() === 'en' ? 'en' : 'pt-BR';
    document.title = 'Monte Castello — FEB 1944';
    $('tagline').textContent = t('tagline');
    $('mission-name').textContent = t('mission');
    $('btn-play').textContent = t('play');
    $('btn-help').textContent = t('briefing');
    $('btn-resume').textContent = t('resume');
    $('btn-restart').textContent = t('restart');
    $('btn-pause-help').textContent = t('briefing');
    $('btn-retry').textContent = t('retry');
    $('btn-menu').textContent = t('menu');
    $('btn-help-back').textContent = t('back');
    $('pause-title').textContent = t('paused');
    $('help-title').textContent = t('helpTitle');
    $('help-brief').textContent = t('brief');
    $('aim-prompt').textContent = t('aim');
    $('health-label').textContent = t('health');
    $('sens-label').textContent = t('sens');
    $('btn-lang-pt').setAttribute('aria-pressed', getLang() === 'pt' ? 'true' : 'false');
    $('btn-lang-en').setAttribute('aria-pressed', getLang() === 'en' ? 'true' : 'false');
    const rows = HELP_ROWS[getLang()];
    const body = $('help-rows');
    body.replaceChildren();
    for (let i = 0; i < rows.length; i++) {
      const line = document.createElement('div');
      const k = document.createElement('span');
      const v = document.createElement('span');
      k.textContent = rows[i][0];
      v.textContent = rows[i][1];
      line.append(k, v);
      body.append(line);
    }
    const acts = {
      fire: 'touchFire',
      ads: 'touchAds',
      crouch: 'touchCrouch',
      reload: 'touchReload',
      grenade: 'touchGrenade',
      jump: 'touchJump',
    };
    document.querySelectorAll('#touch-buttons button').forEach((btn) => {
      const key = acts[btn.dataset.act];
      if (key) btn.textContent = t(key);
    });
  }

  function setMode(mode) {
    title.classList.toggle('hidden', mode !== 'title');
    hud.classList.toggle('hidden', mode !== 'play' && mode !== 'pause');
    pauseEl.classList.toggle('hidden', mode !== 'pause');
    endEl.classList.toggle('hidden', mode !== 'victory' && mode !== 'defeat');
    document.body.classList.toggle('playing', mode === 'play' || mode === 'pause');
    $('crosshair').style.visibility = mode === 'play' ? 'visible' : 'hidden';
    if (mode !== 'pause' && mode !== 'title') help.classList.add('hidden');
    if (mode !== 'play') $('aim-prompt').classList.add('hidden');
  }

  function setEnd(kind) {
    $('end-kicker').textContent = kind === 'victory' ? 'FEB 1944' : 'FEB 1944';
    $('end-title').textContent = kind === 'victory' ? t('victoryTitle') : t('defeatTitle');
    $('end-body').textContent = kind === 'victory' ? t('victoryBody') : t('defeatBody');
    $('btn-retry').textContent = kind === 'victory' ? t('restart') : t('retry');
  }

  function setStats(rows) {
    const box = $('end-stats');
    box.replaceChildren();
    for (let i = 0; i < rows.length; i++) {
      const line = document.createElement('div');
      const a = document.createElement('span');
      const b = document.createElement('span');
      a.textContent = rows[i][0];
      b.textContent = rows[i][1];
      line.append(a, b);
      box.append(line);
    }
  }

  $('btn-play').addEventListener('click', () => handlers.onPlay());
  $('btn-help').addEventListener('click', () => help.classList.remove('hidden'));
  $('btn-help-back').addEventListener('click', () => help.classList.add('hidden'));
  $('btn-resume').addEventListener('click', () => handlers.onResume());
  $('btn-restart').addEventListener('click', () => handlers.onRestart());
  $('btn-pause-help').addEventListener('click', () => help.classList.remove('hidden'));
  $('btn-retry').addEventListener('click', () => handlers.onRestart());
  $('btn-menu').addEventListener('click', () => handlers.onMenu());
  $('btn-mute').addEventListener('click', () => handlers.onMute());
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setLang(btn.dataset.lang);
      apply();
      handlers.onLang();
      handlers.onMuteLabel();
    });
  });
  $('sens').addEventListener('input', () => {
    handlers.onSens(Number($('sens').value) / 1000);
  });

  bindTouch();
  apply();

  return {
    touch,
    apply,
    setMode,
    setEnd,
    setStats,
    setHealth(frac) {
      $('health-fill').style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
      $('health-fill').style.background = frac > 0.45 ? '#3adf32' : frac > 0.25 ? '#e0b43a' : '#e04532';
    },
    setAmmo(count, name, nades) {
      $('ammo-count').textContent = count;
      $('ammo-name').textContent = name;
      $('nade-count').textContent = `G  ${nades}`;
    },
    setObjective(kicker, text) {
      $('obj-kicker').textContent = kicker;
      $('objective').textContent = text;
    },
    setMg(text, firing) {
      const el = $('mg-status');
      el.textContent = text;
      el.classList.toggle('hidden', !text);
      el.classList.toggle('firing', !!firing);
    },
    setSubtitle(text) {
      const el = $('subtitle');
      el.textContent = text;
      el.classList.toggle('hidden', !text);
    },
    setAim(on) {
      $('aim-prompt').classList.toggle('hidden', !on);
    },
    setCrosshair(ads) {
      $('crosshair').classList.toggle('ads', ads > 0.65);
    },
    setMuteLabel(muted) {
      $('btn-mute').textContent = muted ? t('soundOff') : t('soundOn');
    },
    setSens(value) {
      $('sens').value = String(Math.round(value * 1000));
    },
    helpOpen: () => !help.classList.contains('hidden'),
    closeHelp: () => help.classList.add('hidden'),
    pingHit() { hitT = 0.12; },
    damage() { painT = 0.45; },
    flash() { flashT = 0.28; },
    tick(dt) {
      if (hitT > 0) hitT -= dt;
      $('hitmarker').style.opacity = hitT > 0 ? String(hitT / 0.12) : '0';
      if (painT > 0) painT -= dt;
      $('vignette').style.opacity = painT > 0 ? String(Math.min(0.72, painT * 1.4)) : '0';
      if (flashT > 0) flashT -= dt;
      $('flash').style.opacity = flashT > 0 ? String(flashT * 1.6) : '0';
    },
  };

  function bindTouch() {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const force = new URLSearchParams(location.search).has('touch');
    if (coarse || force) document.body.classList.add('touch-mode');
    window.addEventListener('touchstart', () => {
      document.body.classList.add('touch-mode');
    }, { once: true, passive: true });

    const zone = $('stick-zone');
    const nub = $('stick-nub');
    let sid = null;
    const max = 58;
    function stick(x, y) {
      const dx = Math.max(-max, Math.min(max, x));
      const dy = Math.max(-max, Math.min(max, y));
      nub.style.transform = `translate(${dx}px, ${dy}px)`;
      touch.moveX = dx / max;
      touch.moveY = -dy / max;
    }
    zone.addEventListener('pointerdown', (e) => {
      sid = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      stick(0, 0);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== sid) return;
      const rect = zone.getBoundingClientRect();
      stick(e.clientX - (rect.left + rect.width / 2), e.clientY - (rect.top + rect.height / 2));
    });
    function endStick(e) {
      if (sid !== null && e.pointerId !== sid) return;
      sid = null;
      stick(0, 0);
    }
    zone.addEventListener('pointerup', endStick);
    zone.addEventListener('pointercancel', endStick);

    const look = $('look-zone');
    let lid = null;
    let lx = 0;
    let ly = 0;
    look.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      lid = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lid) return;
      touch.lookDX += e.clientX - lx;
      touch.lookDY += e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
    });
    function endLook(e) {
      if (e.pointerId === lid) lid = null;
    }
    look.addEventListener('pointerup', endLook);
    look.addEventListener('pointercancel', endLook);

    document.querySelectorAll('#touch-buttons button').forEach((btn) => {
      const act = btn.dataset.act;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (act === 'fire') touch.fire = true;
        else if (act === 'ads') {
          touch.ads = !touch.ads;
          btn.classList.toggle('latched', touch.ads);
        } else if (act === 'crouch') {
          touch.crouch = !touch.crouch;
          btn.classList.toggle('latched', touch.crouch);
        } else if (act === 'reload') touch.reload = true;
        else if (act === 'grenade') touch.grenade = true;
        else if (act === 'jump') touch.jump = true;
      });
      btn.addEventListener('pointerup', () => {
        if (act === 'fire') touch.fire = false;
      });
      btn.addEventListener('pointercancel', () => {
        if (act === 'fire') touch.fire = false;
      });
    });
  }
}
