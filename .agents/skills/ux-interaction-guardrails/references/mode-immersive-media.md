# Layer 2 (Mode M4): Immersive Media & Content Consumption (`mode-immersive-media`)

Target screens: Video/audio streaming sites, media players, galleries, content feeds, and long-form reading platforms.

## 1. Uninterrupted Immersion & Progressive Player Chrome

- **Zero Mid-Consumption Blocking Modals**: Never interrupt active video/audio playback or reading scroll with modal dialogs unless explicitly opened by the user or required by a hard entitlement/age gate.
- **2-Level Cap on Player & Reader Controls**:
  - Keep only primary controls on the top surface (Play/Pause, Seek bar, Volume, Fullscreen, Next/Queue).
  - Consolidate secondary controls (playback speed, resolution/bitrate, captions/audio tracks, report) inside a single gear popover capped at **maximum 2 levels**.
  - Fade out overlay chrome during pointer inactivity in active playback and restore instantly on pointer move, tap, or keyboard focus.

## 2. Media Keyboard Accelerators & Input Focus Guard

- Support expected desktop media accelerators (`Space` or `K` play/pause, `F` fullscreen, `M` mute, `J`/`L` or `ArrowLeft`/`ArrowRight` seek, `ArrowUp`/`ArrowDown` volume).
- **Strict Input Isolation**: Immediately disable single-key media shortcuts whenever keyboard focus enters a search bar, live chat box, or comment `<input>` / `<textarea>`.

## 3. Aspect-Locked Feeds & Continuity

- **Zero-CLS Media Skeletons**: Lock exact container aspect ratios (`aspect-video` `16:9`, `2:3` poster, or `1:1`) on loading skeletons so carousels and grids never jump as thumbnails load.
- **Optimistic Micro-Interactions**: Toggle Like, Bookmark/Watchlist, Subscribe, and Copy Timestamp Link immediately inline without confirmation popups.
- **Non-Navigating Overlays & Resume State**: Open episode notes, playlists, or share panels in a Drawer or theater overlay without unloading the active player, and persist playback timestamp, volume, and feed scroll position across navigation.
