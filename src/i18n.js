const STR = {
  play: { pt: 'JOGAR', en: 'PLAY' },
  help: { pt: 'INSTRUÇÕES', en: 'BRIEFING' },
  back: { pt: 'VOLTAR', en: 'BACK' },
  resume: { pt: 'CONTINUAR', en: 'RESUME' },
  retry: { pt: 'RECOMEÇAR', en: 'RETRY' },
  mute: { pt: 'SOM', en: 'SOUND' },
  titleSub: { pt: '21 FEV 1945', en: '21 FEB 1945' },
  brief: {
    pt: '21 de fevereiro de 1945, 05h30. Depois de três meses de tentativas e de um inverno terrível, o 1º Regimento de Infantaria — Regimento Sampaio — sobe para tomar Monte Castello. À esquerda, a 10ª Divisão de Montanha americana segura Belvedere e Mazzancana. No alto, a 232ª Divisão de Infantaria espera em casamatas e trincheiras. Você segue com o I Batalhão, pelo flanco: Fornace, as cotas 875 e 930, Fornello, e a crista — cota 977.',
    en: '21 February 1945, 05:30. After three months of failed attempts and a terrible winter, the 1st Infantry Regiment — Sampaio — climbs to take Monte Castello. On the left, the U.S. 10th Mountain Division holds Belvedere and Mazzancana. Above, the German 232nd Infantry Division waits in casemates and trenches. You go with the 1st Battalion, up the flank: Fornace, elevations 875 and 930, Fornello, and the crest — elevation 977.',
  },
  objHead: { pt: 'MONTE CASTELLO — 21 FEV 1945', en: 'MONTE CASTELLO — 21 FEB 1945' },
  o1: { pt: 'FORNACE', en: 'FORNACE' },
  o2: { pt: 'COTAS 875-930', en: 'ELEV. 875-930' },
  o3: { pt: 'FORNELLO', en: 'FORNELLO' },
  o4: { pt: 'CUME 977', en: 'SUMMIT 977' },
  vida: { pt: 'VIDA', en: 'VIDA' },
  municao: { pt: 'MUNIÇÃO', en: 'MUNIÇÃO' },
  hora: { pt: 'HORA', en: 'HORA' },
  granadas: { pt: 'GRANADAS', en: 'GRANADAS' },
  start: { pt: 'Linha de partida, Mazzancana. Fornace à frente.', en: 'Start line, Mazzancana. Fornace is ahead.' },
  fornace: { pt: 'Fornace neutralizada. Nove horas.', en: 'Fornace is clear. Nine o’clock.' },
  cotas: { pt: 'Cotas 875 e 930 tomadas. O centro ainda luta em Fornello.', en: 'Elevations 875 and 930 are taken. The center is still fighting at Fornello.' },
  fornello: { pt: 'Fornello livre. A artilharia divisionária bate na crista.', en: 'Fornello is clear. Divisional artillery is hitting the crest.' },
  crest: { pt: 'Casamata da cota 977. Granada na seteira, ou a entrada de trás.', en: 'Casemate on elevation 977. Grenade the slit, or the rear entrance.' },
  mgFire: { pt: 'METRALHADORA — DISPARANDO', en: 'MACHINE GUN — FIRING' },
  mgWin: { pt: 'METRALHADORA — RECARREGANDO', en: 'MACHINE GUN — RELOADING' },
  cover: { pt: 'Cobertura. A metralhadora varre o centro.', en: 'Cover. The machine gun sweeps the center.' },
  victoryT: { pt: 'COTA 977 OCUPADA', en: 'ELEVATION 977 HELD' },
  victoryB: { pt: 'Fim da tarde, 17h30. A crista de Monte Castello ficou com o 1º RI.', en: 'Late afternoon, 17:30. The crest of Monte Castello is held by the 1st Infantry Regiment.' },
  defeatT: { pt: 'A SUBIDA PAROU', en: 'THE CLIMB STOPPED' },
  defeatB: { pt: 'O pelotão não chegou à crista. A missão recomeça na linha de partida.', en: 'The platoon did not reach the crest. The mission restarts on the start line.' },
  aim: { pt: 'CLIQUE PARA MIRAR', en: 'CLICK TO AIM' },
  paused: { pt: 'PAUSA', en: 'PAUSED' },
  controls: {
    pt: 'WASD mover · Shift correr · Ctrl agachar · mouse olhar · esquerdo atirar · direito mirar · R recarregar · 1 Garand · 2 Thompson · G granada · Esc pausa. No telefone: manche à esquerda, arrastar para mirar, botões à direita.',
    en: 'WASD move · Shift sprint · Ctrl crouch · mouse look · left fire · right aim · R reload · 1 Garand · 2 Thompson · G grenade · Esc pause. On a phone: stick on the left, drag to aim, buttons on the right.',
  },
};

let lang = 'pt';
export function getLang() { return lang; }
export function setLang(next) {
  lang = next === 'en' ? 'en' : 'pt';
  try { localStorage.setItem('monte-lang', lang); } catch { /* ignore */ }
}
export function loadLang() {
  try {
    const s = localStorage.getItem('monte-lang');
    if (s === 'en' || s === 'pt') lang = s;
  } catch { /* ignore */ }
}
export function t(key) {
  const row = STR[key];
  return row ? (row[lang] || row.pt) : key;
}
