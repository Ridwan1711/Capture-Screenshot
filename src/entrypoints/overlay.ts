import { onMessage, type CaptureSelection, type PageMetrics } from '@/lib/messaging';
import { ok, err, errorMessage, type Rect } from '@/lib/types';

/**
 * The on-page half of screenshot capture.
 *
 * An *unlisted* script, injected on demand with `chrome.scripting.executeScript`
 * under `activeTab`. That distinction matters: declaring it as a content script
 * — even one registered at runtime — makes WXT add `<all_urls>` to
 * `host_permissions`, and Chrome then warns that the extension can "read and
 * change all your data on all websites". Injecting on demand keeps the manifest
 * free of host permissions entirely, which is what ADR-0003 §4 asks for.
 *
 * The trade-off is that this file gets injected once per capture, so it must be
 * safe to run more than once — hence the install guard.
 *
 * Deliberately free of React: this runs inside every page the user captures,
 * and ADR-0002 flags content script weight as the known downside of the React
 * choice. Plain DOM in a shadow root keeps it small and keeps page CSS out.
 */
export default defineUnlistedScript(() => {
  const INSTALLED = '__captureOverlayInstalled__';
  const scope = window as unknown as Record<string, unknown>;
  // Re-injection is normal (one per capture). Keep the first set of handlers.
  if (scope[INSTALLED]) return;
  scope[INSTALLED] = true;

  installOverlay();
});

const Z_INDEX = 2_147_483_600;

/** Waits for two frames, so a DOM change is guaranteed to be on screen. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function measure(): PageMetrics {
  const de = document.documentElement;
  const body = document.body as HTMLElement | null;

  // Pages disagree about which element holds the scroll height; take the largest.
  const docHeight = Math.max(
    de.scrollHeight,
    de.offsetHeight,
    de.clientHeight,
    body?.scrollHeight ?? 0,
    body?.offsetHeight ?? 0,
  );
  const docWidth = Math.max(
    de.scrollWidth,
    de.offsetWidth,
    de.clientWidth,
    body?.scrollWidth ?? 0,
    body?.offsetWidth ?? 0,
  );

  return {
    docWidth,
    docHeight,
    // clientWidth/Height exclude scrollbars, which is what we want to keep.
    viewportWidth: de.clientWidth,
    viewportHeight: de.clientHeight,
    scrollX: Math.round(window.scrollX),
    scrollY: Math.round(window.scrollY),
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}

// ── Overlay chrome ──────────────────────────────────────────────────────────

const STYLE = `
  :host { all: initial; }
  .root {
    position: fixed;
    inset: 0;
    z-index: ${Z_INDEX};
    font: 500 12px/1.4 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    color: #fff;
  }
  .root[data-interactive='true'] { cursor: crosshair; }
  .root[data-interactive='false'] { pointer-events: none; }

  .veil { position: absolute; inset: 0; background: rgba(9, 11, 16, 0.42); }

  /* The selection is a hole punched through the veil with a huge ring shadow. */
  .selection {
    position: absolute;
    box-shadow: 0 0 0 100vmax rgba(9, 11, 16, 0.42);
    border: 1.5px solid #7c74f0;
    background: transparent;
    pointer-events: none;
  }
  .highlight {
    position: absolute;
    border: 2px solid #7c74f0;
    background: rgba(124, 116, 240, 0.16);
    border-radius: 2px;
    pointer-events: none;
    transition: all 60ms linear;
  }
  .badge {
    position: absolute;
    padding: 4px 8px;
    border-radius: 6px;
    background: #12141a;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
    white-space: nowrap;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }
  .hint {
    position: fixed;
    left: 50%;
    top: 20px;
    transform: translateX(-50%);
    padding: 8px 14px;
    border-radius: 999px;
    background: #12141a;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
    pointer-events: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .hint kbd {
    font: inherit;
    background: rgba(255, 255, 255, 0.14);
    border-radius: 4px;
    padding: 1px 5px;
  }
  .spinner {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #fff;
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

interface Overlay {
  root: HTMLDivElement;
  host: HTMLDivElement;
  destroy: () => void;
}

function createOverlay(interactive: boolean): Overlay {
  const host = document.createElement('div');
  host.style.cssText = 'all: initial; position: static;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = STYLE;

  const root = document.createElement('div');
  root.className = 'root';
  root.dataset.interactive = String(interactive);

  shadow.append(style, root);
  document.documentElement.append(host);

  return {
    root,
    host,
    destroy: () => host.remove(),
  };
}

function element(tag: string, className: string, parent: HTMLElement): HTMLDivElement {
  const node = document.createElement(tag) as HTMLDivElement;
  node.className = className;
  parent.append(node);
  return node;
}

/** Positions a badge near the rect, flipping inside the viewport when it would clip. */
function placeBadge(badge: HTMLElement, rect: Rect): void {
  const below = rect.y + rect.height + 8;
  const fitsBelow = below + 26 < window.innerHeight;
  badge.style.left = `${Math.max(4, Math.min(window.innerWidth - 120, rect.x))}px`;
  badge.style.top = `${fitsBelow ? below : Math.max(4, rect.y - 28)}px`;
}

// ── Region selection ────────────────────────────────────────────────────────

function selectRegion(): Promise<Rect | null> {
  return new Promise((resolve) => {
    const overlay = createOverlay(true);
    element('div', 'veil', overlay.root);
    const box = element('div', 'selection', overlay.root);
    box.style.display = 'none';
    const badge = element('div', 'badge', overlay.root);
    badge.style.display = 'none';
    const hint = element('div', 'hint', overlay.root);
    hint.innerHTML = 'Drag to select an area <kbd>Esc</kbd> to cancel';

    let origin: { x: number; y: number } | null = null;
    let current: Rect = { x: 0, y: 0, width: 0, height: 0 };

    const finish = (result: Rect | null) => {
      window.removeEventListener('keydown', onKeyDown, true);
      overlay.root.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      overlay.destroy();
      resolve(result);
    };

    const rectFrom = (event: PointerEvent): Rect => {
      const start = origin ?? { x: event.clientX, y: event.clientY };
      return {
        x: Math.min(start.x, event.clientX),
        y: Math.min(start.y, event.clientY),
        width: Math.abs(event.clientX - start.x),
        height: Math.abs(event.clientY - start.y),
      };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      origin = { x: event.clientX, y: event.clientY };
      box.style.display = 'block';
      badge.style.display = 'block';
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!origin) return;
      current = rectFrom(event);
      box.style.left = `${current.x}px`;
      box.style.top = `${current.y}px`;
      box.style.width = `${current.width}px`;
      box.style.height = `${current.height}px`;
      badge.textContent = `${Math.round(current.width)} × ${Math.round(current.height)}`;
      placeBadge(badge, current);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!origin) return;
      current = rectFrom(event);
      // Ignore stray clicks; a real selection needs some area.
      if (current.width < 5 || current.height < 5) {
        origin = null;
        box.style.display = 'none';
        badge.style.display = 'none';
        return;
      }
      finish(current);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      finish(null);
    };

    overlay.root.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('keydown', onKeyDown, true);
  });
}

// ── Element picking ─────────────────────────────────────────────────────────

function selectElement(): Promise<Rect | null> {
  return new Promise((resolve) => {
    // Non-interactive so `elementFromPoint` sees the page, not the overlay.
    // Events are still observed via capture-phase window listeners.
    const overlay = createOverlay(false);
    const highlight = element('div', 'highlight', overlay.root);
    highlight.style.display = 'none';
    const badge = element('div', 'badge', overlay.root);
    badge.style.display = 'none';
    const hint = element('div', 'hint', overlay.root);
    hint.innerHTML = 'Click an element to capture it <kbd>Esc</kbd> to cancel';

    let hovered: Element | null = null;
    const previousCursor = document.documentElement.style.cursor;
    document.documentElement.style.cursor = 'crosshair';

    // The page must not react to the pick, so every button event in the
    // sequence is swallowed, not just the one that completes it.
    const SWALLOWED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'] as const;

    /**
     * Cancelling `pointerdown` tells the browser to skip the compatibility
     * mouse events entirely, so the page never sees mousedown/mouseup/click.
     * The catch is that it applies to us too — `click` never fires here, which
     * is why the pick completes on `pointerup`.
     *
     * Browsers that fire a trailing `click` anyway (the Firefox port will) would
     * otherwise deliver it to the page after our listeners are gone, so one
     * short-lived swallower outlives the overlay to absorb it.
     */
    const swallowTrailingClick = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const finish = (result: Rect | null) => {
      window.removeEventListener('pointermove', onPointerMove, true);
      for (const type of SWALLOWED) window.removeEventListener(type, onButtonEvent, true);
      window.removeEventListener('keydown', onKeyDown, true);
      document.documentElement.style.cursor = previousCursor;
      overlay.destroy();

      window.addEventListener('click', swallowTrailingClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallowTrailingClick, true), 300);

      resolve(result);
    };

    const onPointerMove = (event: PointerEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (!target || target === hovered) return;
      hovered = target;

      const box = target.getBoundingClientRect();
      highlight.style.display = 'block';
      highlight.style.left = `${box.left}px`;
      highlight.style.top = `${box.top}px`;
      highlight.style.width = `${box.width}px`;
      highlight.style.height = `${box.height}px`;

      badge.style.display = 'block';
      badge.textContent = `${target.tagName.toLowerCase()} · ${Math.round(box.width)} × ${Math.round(box.height)}`;
      placeBadge(badge, { x: box.left, y: box.top, width: box.width, height: box.height });
    };

    const onButtonEvent = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      // `pointerup` completes the pick — see the note on `swallowTrailingClick`
      // for why this cannot be `click`. Every other event is only blocked.
      if (event.type !== 'pointerup') return;

      const mouse = event as MouseEvent;
      const target = hovered ?? document.elementFromPoint(mouse.clientX, mouse.clientY);
      const box = target?.getBoundingClientRect();
      if (!box || box.width < 1 || box.height < 1) {
        finish(null);
        return;
      }
      finish({ x: box.left, y: box.top, width: box.width, height: box.height });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      finish(null);
    };

    window.addEventListener('pointermove', onPointerMove, true);
    for (const type of SWALLOWED) window.addEventListener(type, onButtonEvent, true);
    window.addEventListener('keydown', onKeyDown, true);
  });
}

// ── Full-page freeze / scroll / thaw ────────────────────────────────────────

/**
 * A neutralised element and the inline styles needed to put it back exactly
 * as it was — including whether the property was set at all.
 */
interface Neutralised {
  element: HTMLElement;
  property: 'visibility' | 'position';
  value: string;
  priority: string;
}

/** Walking a huge DOM with getComputedStyle is slow; cap the work. */
const STICKY_SCAN_LIMIT = 12_000;

interface FrozenState {
  scrollX: number;
  scrollY: number;
  htmlScrollBehavior: string;
  bodyScrollBehavior: string;
  neutralised: Neutralised[];
}

let frozen: FrozenState | null = null;

/**
 * Stops floating chrome from being photographed into every strip.
 *
 * `fixed` elements are hidden outright — they are pinned to the viewport and
 * have no place in the flow, so a hidden one leaves no gap. `sticky` elements
 * are demoted to `static` instead of hidden, so they still render once at
 * their natural position in the document rather than leaving a blank band.
 */
function neutraliseFloating(): Neutralised[] {
  const changed: Neutralised[] = [];
  const all = document.body?.querySelectorAll<HTMLElement>('*') ?? [];
  const limit = Math.min(all.length, STICKY_SCAN_LIMIT);

  for (let index = 0; index < limit; index += 1) {
    const node = all[index];
    if (!node) continue;

    const position = getComputedStyle(node).position;
    const property = position === 'fixed' ? 'visibility' : position === 'sticky' ? 'position' : null;
    if (!property) continue;

    changed.push({
      element: node,
      property,
      value: node.style.getPropertyValue(property),
      priority: node.style.getPropertyPriority(property),
    });
    node.style.setProperty(property, property === 'visibility' ? 'hidden' : 'static', 'important');
  }
  return changed;
}

function freeze(hideSticky: boolean): PageMetrics {
  if (frozen) thaw();

  const html = document.documentElement;
  const body = document.body as HTMLElement | null;

  frozen = {
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    htmlScrollBehavior: html.style.scrollBehavior,
    bodyScrollBehavior: body?.style.scrollBehavior ?? '',
    neutralised: [],
  };

  // Smooth scrolling would make every `scrollTo` land after we capture.
  html.style.setProperty('scroll-behavior', 'auto', 'important');
  body?.style.setProperty('scroll-behavior', 'auto', 'important');

  if (hideSticky) frozen.neutralised = neutraliseFloating();

  // Measured *after* neutralising: demoting sticky elements to static can
  // change the document height we are about to stitch against.
  return measure();
}

function thaw(): void {
  if (!frozen) return;
  const html = document.documentElement;
  const body = document.body as HTMLElement | null;

  for (const { element: node, property, value, priority } of frozen.neutralised) {
    if (value) node.style.setProperty(property, value, priority);
    else node.style.removeProperty(property);
  }

  html.style.scrollBehavior = frozen.htmlScrollBehavior;
  if (body) body.style.scrollBehavior = frozen.bodyScrollBehavior;
  window.scrollTo(frozen.scrollX, frozen.scrollY);

  frozen = null;
}

// ── Message wiring ──────────────────────────────────────────────────────────

function installOverlay(): void {
  onMessage('overlay:measure', () => {
    try {
      return ok(measure());
    } catch (cause) {
      return err(errorMessage(cause));
    }
  });

  onMessage('overlay:select', async ({ mode }) => {
    try {
      const rect = mode === 'region' ? await selectRegion() : await selectElement();
      if (!rect) return ok(null);

      // The overlay is gone by now, but the browser may not have painted the
      // removal yet — capturing too early would bake the dimming veil in.
      await nextPaint();

      const metrics = measure();
      const selection: CaptureSelection = {
        // Viewport -> document coordinates, so the service worker can decide
        // between a single capture and a full-page stitch.
        rect: {
          x: rect.x + metrics.scrollX,
          y: rect.y + metrics.scrollY,
          width: rect.width,
          height: rect.height,
        },
        metrics,
      };
      return ok(selection);
    } catch (cause) {
      return err(errorMessage(cause));
    }
  });

  onMessage('overlay:freeze', ({ hideSticky }) => {
    try {
      return ok(freeze(hideSticky));
    } catch (cause) {
      return err(errorMessage(cause));
    }
  });

  onMessage('overlay:scrollTo', async ({ x, y }) => {
    try {
      window.scrollTo(x, y);
      await nextPaint();
      // Give lazy-loaded images and scroll-triggered animations a moment to
      // settle before the strip is captured.
      await wait(90);
      return ok({ scrollX: Math.round(window.scrollX), scrollY: Math.round(window.scrollY) });
    } catch (cause) {
      return err(errorMessage(cause));
    }
  });

  onMessage('overlay:thaw', async () => {
    try {
      thaw();
      await nextPaint();
      return ok(null);
    } catch (cause) {
      return err(errorMessage(cause));
    }
  });
}
