# Plan: native GTK Apple Music client

A high-performance Apple Music client for experimenting with new music
player UIs: GTK4 with libadwaita styling, metadata from the Apple Music API,
audio through MusicKit.

**The hard part is playback, not the UI.** MusicKit is native only on Apple
platforms and Android, and Apple Music's full-length audio is DRM-protected.
In browsers that protection runs through Widevine, which desktop WebKitGTK
doesn't ship. So on Linux, audio has to come from a small hidden browser
engine with Widevine, running MusicKit on the Web for playback only. Cider,
the existing Electron-based Apple Music client, does the same. Everything
visible stays native GTK.

## Architecture

```
┌─────────────── GTK4 + libadwaita app (Rust) ───────────────┐
│  UI ── view models ── library store (SQLite) ── API client  │
│                     │                                       │
│              playback controller ── MPRIS (media keys)      │
└──────────────────────┼──────────────────────────────────────┘
                       │ IPC (JSON over a Unix socket)
        ┌──────────────┴──────────────┐
        │ Headless playback engine    │  Electron with Widevine (castlabs build)
        │ MusicKit on the Web: sign-in,│  no visible window except for sign-in
        │ queue, play, seek, events   │
        └─────────────────────────────┘
```

- **Language: Rust with gtk4-rs and libadwaita-rs.** Fast, safe background
  threads for fetching and decoding, mature GNOME bindings.
- **Metadata goes straight from Rust to the REST API**, using the developer
  token plus the Music User Token, which the engine hands over after sign-in.
- **The engine only plays audio:** queue, play, pause, seek, volume, plus
  progress and track-change events. All other logic stays native.

## Performance design

- **Real list recycling:** `GtkGridView` and `GtkListView` reuse a screen's
  worth of widgets while scrolling instead of rebuilding rows, so there's no
  style recalculation storm like in Apple's web grid.
- **Cover pipeline:**
  - Fill in the `{w}x{h}` artwork URL template with exactly the displayed
    size times the display scale.
  - Decode on a thread pool.
  - Keep an in-memory cache of recently shown covers.
  - Keep a disk cache keyed by URL. Covers never change, so it never needs
    to expire.
- **Local library mirror:** store the library in SQLite and sync it in the
  background, 100 items per request (the API maximum). Startup and scrolling
  never wait on the network, and searching your own library works offline.
- **Fetch ahead:** load the album list and covers for the next screen in
  advance, and request an album's tracks on hover or keyboard focus.
- **No animations beyond libadwaita's own.** The UI thread never waits on
  network or decoding.

## Features and the API calls behind them

| Feature | Endpoint (`/v1/…`) |
|---|---|
| Search | `catalog/{sf}/search`, `me/library/search` |
| Albums | `me/library/albums`, `catalog/{sf}/albums/{id}` (+ `/tracks`) |
| Playlists | `me/library/playlists` (+ `/tracks`) |
| Playlist editing | `POST me/library/playlists` (create), `POST …/{id}/tracks` (add) |
| Favorite songs and albums | `me/favorites` ("add to favorites") and `me/ratings/{type}/{id}` |
| Artist page | `catalog/{sf}/artists/{id}?views=top-songs,full-albums,singles,…` |
| Playback | MusicKit on the Web in the engine: `setQueue`, `play`, `seekToTime`, events |

**To verify: removing, reordering, renaming and deleting playlist tracks.**
As far as is known, the public API only creates playlists and adds tracks.
Apple's own web player can do more, but through private endpoints that
shouldn't be relied on.

## Milestones

1. **Playback spike (first, because it's the riskiest):** Electron with
   Widevine (castlabs build) plus MusicKit on the Web. Sign in, play a
   full-length track, and control it from a small command-line tool over the
   socket. Settles whether Linux playback works and whether Apple requires a
   signed Widevine module for full-length tracks. Needs the developer token.
2. **UI shell (possible before the membership):** libadwaita window with a
   sidebar, album grid, album page and artist page, fed by sample data shaped
   like real API responses.
3. **API client and library sync:** developer token generation, Rust API
   client, SQLite mirror, artwork cache.
4. **Playback integration:** queue, now-playing bar, MPRIS for media keys and
   the GNOME media controls, restoring the queue on restart.
5. **Features:** search, playlists with create and add, favorites, artist
   views.
6. **Polish:** keyboard navigation, offline handling, running the engine only
   while audio plays.

## Risks and open questions

- **DRM on Linux:** whether Apple accepts Widevine in a self-built engine,
  and whether the module needs signing for full-length audio. Without that,
  only 30-second previews play.
- **Engine memory:** Electron adds roughly 100–200 MB; starting it on demand
  reduces that.
- **Unpublished rate limits:** a full library sync should go gently, with
  backoff on `429 Too Many Requests`.
- **Terms:** check the MusicKit terms before distributing anything.
