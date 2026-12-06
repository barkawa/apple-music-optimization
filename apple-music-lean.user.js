// ==UserScript==
// @name         Apple Music – faster artwork
// @namespace    local.apple-music-lean
// @version      1.1.0
// @description  Shows covers sooner after scrolling and loads smaller, cheaper-to-decode covers in library grids.
// @match        https://music.apple.com/*
// @run-at       document-start
// @inject-into  content
// @sandbox      DOM
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  /*
   * 1. Skip the forced style recalc in Apple's cover load handler
   *
   * When a cover finishes loading, Apple's artwork component calls
   * getComputedStyle(img).opacity to decide whether the fade-in is done.
   * That forces the browser to finish all pending style work right away:
   * on the library albums page about 1,000 elements, 30–100 ms each time,
   * once per cover. After a scroll jump these run back to back and delay
   * the covers by 1–2 s.
   *
   * The handler only reads opacity, and Apple sets the fade through the
   * img's inline style, so answer from that instead. The shortcut applies
   * only to the first call on an artwork <img> during its own load event;
   * every other call goes to the real getComputedStyle.
   */
  const justLoaded = new WeakSet();

  document.addEventListener('load', event => {
    const img = event.target;
    if (img.tagName !== 'IMG' || !img.classList.contains('artwork-component__image')) return;

    justLoaded.add(img);
    // Close the window once this load event has been fully dispatched
    setTimeout(() => justLoaded.delete(img));
  }, true);

  /*
   * The script runs as an extension content script, because Apple's
   * Content Security Policy blocks scripts inserted into the page. Firefox
   * lets a content script replace a page function with exportFunction (and
   * hand objects to the page with cloneInto); elsewhere, fall back to
   * patching window directly, which only works when running in the page.
   */
  const inFirefoxContentScript = typeof exportFunction === 'function' && window.wrappedJSObject;
  const pageWindow = inFirefoxContentScript ? window.wrappedJSObject : window;
  const realGetComputedStyle = window.getComputedStyle;

  function patchedGetComputedStyle(element, pseudoElement) {
    if (!pseudoElement && justLoaded.has(element)) {
      justLoaded.delete(element);
      const opacity = element.style.opacity || '1';
      const answer = { opacity, getPropertyValue: name => (name === 'opacity' ? opacity : '') };
      return inFirefoxContentScript ? cloneInto(answer, pageWindow, { cloneFunctions: true }) : answer;
    }
    return realGetComputedStyle.call(window, element, pseudoElement);
  }

  if (inFirefoxContentScript) {
    pageWindow.getComputedStyle = exportFunction(patchedGetComputedStyle, pageWindow, { defineAs: 'getComputedStyle' });
  } else {
    window.getComputedStyle = patchedGetComputedStyle;
  }

  // Marker for checking in the page console: window.__appleMusicLean
  pageWindow.__appleMusicLean = inFirefoxContentScript ? 'active (content script)' : 'active (page)';

  /*
   * 2. Request covers at the size they are shown in library grids
   *
   * The grid's <source sizes> claims 296–316 px per cover, but covers are
   * drawn smaller (e.g. 194 px), so with display scaling above 1 the browser
   * picks the 592 px file: 3× the bytes and 3× the decode time of the
   * 296 px file that would look the same. Rewrite sizes to the real width
   * before the lazy-loaded image starts fetching.
   */
  let coverWidth = null;
  window.addEventListener('resize', () => { coverWidth = null; });

  function measureCoverWidth() {
    const shownCover = document.querySelector('[data-testid="virtual-rows"] img.artwork-component__image');
    if (shownCover && shownCover.clientWidth > 0) coverWidth = shownCover.clientWidth;
  }

  function fixSizes(img) {
    if (!coverWidth) measureCoverWidth();
    if (!coverWidth) return;

    const sizes = coverWidth + 'px';
    for (const source of img.parentElement.querySelectorAll('source')) source.sizes = sizes;
  }

  function startWatchingGrids() {
    // Observe document, not documentElement: at document-start <html> may not exist yet
    new MutationObserver(mutations => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;

          const covers = node.matches('img.artwork-component__image')
            ? [node]
            : node.querySelectorAll('img.artwork-component__image');
          for (const cover of covers) {
            if (cover.closest('[data-testid="virtual-rows"]')) fixSizes(cover);
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }

  startWatchingGrids();
})();
