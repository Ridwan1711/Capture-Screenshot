import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// See docs/adr/0002-tech-stack.md (WXT + React + Tailwind)
// and docs/adr/0003-manifest-v3-implications.md (MV3 permission model).
export default defineConfig({
  srcDir: 'src',
  // WXT resolves publicDir against the project root, not srcDir, so it has to
  // be stated explicitly to keep everything under src/.
  publicDir: 'src/public',
  modules: ['@wxt-dev/module-react'],

  vite: () => ({
    plugins: [tailwindcss()],
  }),

  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',

    // chrome.runtime.getContexts() — used to detect an existing offscreen
    // document — landed in Chrome 116. Everything else we use is older.
    minimum_chrome_version: '116',

    // Deliberately minimal, per ADR-0003 §4. Note there are NO host_permissions
    // and no declared content_scripts: the overlay is injected on demand with
    // chrome.scripting under `activeTab`, so the extension never asks for
    // "read and change all your data on all websites".
    permissions: [
      'activeTab', // grants temporary access to the tab the user acted on
      'scripting', // inject the selection overlay on demand
      'storage', // settings + recording state (survives service worker death)
      'downloads', // save captures to the user's disk (ADR-0004)
      'offscreen', // host MediaRecorder outside the service worker (ADR-0003)
      'tabCapture', // record the current tab
      'clipboardWrite', // copy screenshots as images (SOT §3.4)
      // No `desktopCapture`: screen and window recording goes through the
      // standard getDisplayMedia() picker from the offscreen document, which
      // needs no extension permission at all.
    ],

    commands: {
      'capture-visible': {
        suggested_key: { default: 'Alt+Shift+V' },
        description: '__MSG_cmdCaptureVisible__',
      },
      'capture-fullpage': {
        suggested_key: { default: 'Alt+Shift+F' },
        description: '__MSG_cmdCaptureFullPage__',
      },
      'capture-region': {
        suggested_key: { default: 'Alt+Shift+R' },
        description: '__MSG_cmdCaptureRegion__',
      },
      'toggle-recording': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: '__MSG_cmdToggleRecording__',
      },
    },
  },
});
