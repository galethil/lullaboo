# Lullaboo 🌙

A one-screen PWA for parents that plays soothing sleep sounds for kids. There are 15 sounds in five rows:

- **Noise:** white, pink, brown
- **Ocean:** rolling waves; *Murmur* (deep waves with a murmuring bed and pebbles rustling in the backwash); *Shore* (waves splashing onto sand with fizzing foam)
- **Weather & home:** rain, wind, fan
- **Comfort:** heartbeat, shush, fireplace
- **Nature:** *Whales* (humpback-style song: growly moans, rising whoops and high cries in repeated phrases, through a large underwater reverb over a deep sea hush); *Stream* (a brook built from thousands of tiny synthesised bubbles over a soft rush of water); *Night* (summer-night crickets and a soft breeze)

The first three rows show by default; **Show more** reveals the rest.

A **Sounds / Lullabies** switch above the grid flips it to 9 lullabies: *Brother Jacob*, *Twinkle*, *Brahms' Lullaby*, *Moonlight* (Au clair de la lune), *Silent Night*, *Greensleeves*, *Little Lamb*, *Row Your Boat* and *Amazing Grace*. All are traditional, public-domain melodies. They are synthesised on the device like the sounds (music box, flute, harp, soft piano, marimba), loop seamlessly and work with the timer, fades, favorites and the media widget. Each song has two sliders: **Instrument** blends between two instruments, and the second adds a part that suits the song, such as the other voices of the round in *Brother Jacob*, twinkling stars, strings, a choir, a lute, a cello or a river under the boat. The selected tab is remembered (`lullaboo:tab`), and a dot on the other tab shows when something is playing there.

- **Fully offline, no backend.** Every sound is synthesised on the device with the Web Audio API into a seamless loop, so the app ships no audio files. A service worker precaches the app shell.
- **Sleep timer** (15 min – 3 h). When it runs out, the sound fades away over the last 2 minutes. The fade is scheduled on the audio clock, so it stays on time even when the browser throttles background tabs.
- **Fade out**: lowers the volume continuously to silence over 15 s.
- **Stop now**: stops at once (with a 0.2 s ramp so it doesn't click).
- Tap another sound to crossfade to it. Tap the sound that's playing (its tile, or the orb in the top card) to stop it, like *Stop now*.
- **Favorites**: the heart button next to *Stop now* favorites the selected sound (the one playing, or the one *Play* will start). Favorites move to the top of the grid, newest first, and every other sound shifts one place down. Tap the heart again to send a sound back to its usual place. Favorite tiles show a small heart.
- **Sound controls**: the bottom card has two sliders that shape the current sound while it plays (or, when idle, the sound *Play* will start). Each sound has its own pair, for example *Murmur* (murmur level, with the waves unchanged) and *Waves* (deep ↔ bright) for Murmur, *Tempo* and *Whoosh* for Heartbeat, or *Speed* and *Motor hum* for Fan. *Reset* puts them back to the defaults. When nothing is playing, moving a slider (or *Reset*) plays that sound for 5 seconds so you can hear the change; each further change restarts the 5 seconds, and *Play* (or tapping its tile) keeps it playing. There's no volume slider: sounds play at a normal level, and you set loudness with the device volume.
- **Autostart on startup** (the *Autostart* checkbox in the top card): when it's on and the app is opened, or brought back to the screen, after more than 10 minutes of not being used, it plays the last sound with your saved timer and sound settings. "In use" means on screen or playing sound; reopening within 10 minutes doesn't restart playback. If the browser blocks audio that starts without a tap (iOS always does), the app shows *Tap to start* and the next tap anywhere begins playback.
- **Play**: when nothing is playing, the *Fade out* button becomes *Play*. It replays the last-used sound with the saved timer and sound settings. The last-used sound tile has a thin border.
- **Menu** (the ☰ button, top right) opens a side menu with *Sleep sounds* and *Settings*. Settings has a theme switcher: **Night** (the default, starry sky), **High contrast** (black background, bright text and outlines) and **Light** (light background, dark text). The theme is saved in `lullaboo:theme` and applied before the first paint. Settings is its own screen (`#settings`), so the phone's back button returns to the main screen.
- **Parallax:** the sky scrolls slower than the content, in layers (aurora, stars, moon, clouds) that move at different speeds. It is turned off with *reduce motion*.
- The last-used settings (sound, timer) are saved in `localStorage` as one record, `lullaboo:lastUsed`. The sound-control sliders are saved per sound in `lullaboo:tweaks`, and favorites in `lullaboo:favorites`. Both sit alongside the autostart setting (`lullaboo:autostart`) and the last-used time (`lullaboo:lastActive`). Settings saved under the older individual keys are migrated automatically.

## Stack

Vite · React 19 · TypeScript · Tailwind CSS v4 · vite-plugin-pwa (Workbox) · lucide-react · Nunito (self-hosted)

## Scripts

```bash
npm install
npm run dev                  # dev server (service worker disabled in dev)
npm run build                # type-check + production build with service worker
npm run preview              # serve the production build, to test install/offline
npm run lint                 # oxlint
npm run generate-pwa-assets  # regenerate PNG icons from public/icon.svg
```

## Project layout

```
src/
  audio/generators.ts   procedural sound synthesis into layered, seamless loops
  audio/sounds.ts       sound catalogue (name, icon, colours, generator, two controls each)
  audio/music.ts        lullaby engine: note/chord notation, instruments, accompaniment parts
  audio/songs.ts        lullaby catalogue: melodies, chords, instruments and controls
  audio/engine.ts       playback engine: crossfades, fade-outs, sleep timer, live sound controls
  audio/autostart.ts    last-used tracking and autostart after 10+ min away
  audio/keepAlive.ts    silent <audio> loop that keeps playback alive in the background
  components/           NightSky, MenuDrawer, SettingsScreen, NowPlaying, GridTabs, SoundGrid, SoundTile, TimerPicker, SoundControls
  lib/theme.ts          themes (night, contrast, light): saved choice, applied as data-theme on <html>
  App.tsx               the single screen
```

Tunable constants are in `src/audio/engine.ts`: `MANUAL_FADE_SECONDS` (15), `TIMER_FADE_SECONDS` (120) and `PREVIEW_SECONDS` (5).

Theme colours are CSS variables in `src/index.css`: components use the `ink` colour (text and lines), `canvas`, `surface`, `accent` and `heart` tokens rather than fixed white, so each theme only redefines the variables.

## Notes

- **Background / lock-screen playback:** mobile browsers keep a backgrounded page running only while it plays media through an `<audio>` element; Web Audio alone gets suspended after a few seconds. So while a sound plays, `src/audio/keepAlive.ts` also loops a near-silent `<audio>` track that's generated in code. Android then treats Lullaboo as a media player and keeps playing, with a media widget in the notification shade and on the lock screen:
  - **Pause** in the widget stops the sound within about a second. The widget stays and shows **Play**, which restarts the last sound.
  - Stopping in the app (Stop now, the end of a fade-out, or the sleep timer) removes the widget.
  - If the system pauses or resumes the audio itself (for example, during a phone call), the app follows along.
- **iOS:** add the app to the Home Screen for the full-screen PWA. Sound plays with the silent switch on (via the `playback` audio session and the keep-alive track). Background playback depends on the iOS version, so keeping the screen on (dimmed) is the safest option.
- Installing the app and the service worker need HTTPS (or `localhost`).
