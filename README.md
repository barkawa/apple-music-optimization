# Apple Music web player optimizations

Makes [music.apple.com](https://music.apple.com) lighter on CPU and battery.
Measured in Chromium, used in Firefox.

## What's here

- **`apple-music-lean.user.css`**: removes the backdrop blur, looping and
  scroll-driven animations, and animated covers. Glass surfaces become
  opaque using Apple's own high-contrast colors, so light and dark mode
  both work.
- **`apple-music-lean.user.js`**: shows covers sooner after scrolling by
  skipping a forced style recalculation in Apple's cover load handler
  (up to 2 s per scroll jump). Library grids download covers at the size
  they are displayed (about a third of the bytes and decode time).

## Install (Firefox)

1. **Stylesheet**: either install it in Stylus, or copy it to
   `<profile>/chrome/userContent.css` and set
   `toolkit.legacyUserProfileCustomizations.stylesheets` to `true` in
   `about:config`, then restart Firefox.
2. **Userscript**: install in Violentmonkey or Tampermonkey. In the page
   console, `window.__appleMusicLean` should print
   `'active (content script)'`.
3. **Optional**: add the uBlock Origin filter `||mvod.itunes.apple.com^`
   to stop the app from downloading animated cover videos. It may also
   block music videos.

## Limits

Scrolling the library grid is still CPU-heavy: each new row makes the
browser recalculate styles for the whole rendered grid. That comes from
Apple's code and can't be fixed from a stylesheet or a small script.
