# Monte Castello

Assalto a Monte Castello — a self-contained retro low-poly first-person vertical slice for the indie label **In Hoc Signo Ludimus**.

Winter 1944–45, Apennine Mountains. You climb with three pracinhas of the Força Expedicionária Brasileira, from the forward trenches to the concrete casemate on the crest.

© Rodrigo Torquato Mazzoli. Todos os direitos reservados.

## Play

```bash
npm install
npm run dev
```

Production bundle (relative paths, ready for GitHub Pages or itch.io):

```bash
npm run build
npm run preview
```

The playable site is the static `dist/` folder. Upload that folder as-is.

## Mission

1. Push through the forward trenches and clear the outpost on the slope.
2. Flank the mid-slope under machine-gun fire. Sandbags and rocks stop the MG42; the yellow tracers show when it is firing, and the reload window is when you run. The safe route is to the left.
3. Take the concrete casemate. Put a grenade in the firing slit, or go around to the rear door on the left.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Shift | Sprint |
| Space | Jump |
| C or Ctrl | Crouch |
| Mouse | Look (pointer lock) |
| Left click | Shoot |
| Right click | Iron sights |
| R | Reload |
| 1 / 2 / 3 | M1 Garand, Thompson M1A1, Mk2 grenade |
| G | Throw grenade |
| Wheel | Switch weapon |
| Arrows | Look, if the pointer is not locked |
| Esc | Pause |

On a phone in landscape the touch HUD appears on its own: a movement stick on the left, drag-to-aim on the right, and buttons for fire, aim, crouch, reload, grenade, and jump. Push the stick all the way up to sprint.

The M1 Garand holds 8 rounds. The eighth shot ejects the clip with the metallic ping. The Thompson is for the trenches. Grenades arc with a fuse; a blast in the casemate slit clears the garrison.

The interface is Brazilian Portuguese, with an English toggle on the title screen and the pause menu.

## Arsenal and audio

Weapons, soldiers, terrain, snow, and every sound are procedural. There are no third-party models or audio files. Sound is synthesized in the browser and can be muted from the pause menu.

## License

© Rodrigo Torquato Mazzoli. Todos os direitos reservados.

All rights reserved. No license is granted to copy, modify, or redistribute this work.
