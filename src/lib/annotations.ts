import type { Rect } from './types';

/** Annotation model and rendering, shared by the editor canvas and the exporter. */

export interface Point {
  x: number;
  y: number;
}

export type ToolId =
  | 'select'
  | 'crop'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'pen'
  | 'text'
  | 'highlight'
  | 'blur';

export type Shape =
  | { id: string; type: 'arrow'; from: Point; to: Point; color: string; width: number }
  | { id: string; type: 'line'; from: Point; to: Point; color: string; width: number }
  | { id: string; type: 'rect'; rect: Rect; color: string; width: number }
  | { id: string; type: 'ellipse'; rect: Rect; color: string; width: number }
  | { id: string; type: 'pen'; points: Point[]; color: string; width: number }
  | { id: string; type: 'text'; at: Point; text: string; color: string; size: number }
  | { id: string; type: 'highlight'; rect: Rect; color: string }
  | { id: string; type: 'blur'; rect: Rect; strength: number };

/** Tools that produce a shape by dragging a rectangle. */
export const RECT_TOOLS = new Set<ToolId>(['rect', 'ellipse', 'highlight', 'blur', 'crop']);

export const PALETTE = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#111827',
  '#ffffff',
] as const;

export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Source = CanvasImageSource;

function strokeStyle(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function drawArrow(ctx: Ctx, from: Point, to: Point, width: number): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  // Head scales with the stroke so thin and thick arrows both look right.
  const head = Math.max(9, width * 3.2);

  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 7), to.y - head * Math.sin(angle - Math.PI / 7));
  ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 7), to.y - head * Math.sin(angle + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

/**
 * Blur is drawn by re-painting the *original* image through a CSS filter and
 * clipping it to the rect. Working from the base image rather than the canvas
 * means overlapping blurs don't compound into mush, and the redaction is baked
 * into the exported pixels — there is no layer to peel off afterwards.
 */
function drawBlur(ctx: Ctx, base: Source, rect: Rect, strength: number): void {
  if (rect.width < 1 || rect.height < 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
  ctx.filter = `blur(${strength}px)`;
  ctx.drawImage(base, 0, 0);
  ctx.restore();
}

export function drawShape(ctx: Ctx, shape: Shape, base: Source): void {
  ctx.save();

  switch (shape.type) {
    case 'arrow':
      ctx.fillStyle = shape.color;
      strokeStyle(ctx, shape.color, shape.width);
      drawArrow(ctx, shape.from, shape.to, shape.width);
      break;

    case 'line':
      strokeStyle(ctx, shape.color, shape.width);
      ctx.beginPath();
      ctx.moveTo(shape.from.x, shape.from.y);
      ctx.lineTo(shape.to.x, shape.to.y);
      ctx.stroke();
      break;

    case 'rect':
      strokeStyle(ctx, shape.color, shape.width);
      ctx.strokeRect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height);
      break;

    case 'ellipse':
      strokeStyle(ctx, shape.color, shape.width);
      ctx.beginPath();
      ctx.ellipse(
        shape.rect.x + shape.rect.width / 2,
        shape.rect.y + shape.rect.height / 2,
        Math.max(1, shape.rect.width / 2),
        Math.max(1, shape.rect.height / 2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      break;

    case 'pen': {
      const [first, ...rest] = shape.points;
      if (!first) break;
      strokeStyle(ctx, shape.color, shape.width);
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (const point of rest) ctx.lineTo(point.x, point.y);
      ctx.stroke();
      break;
    }

    case 'text': {
      ctx.font = `600 ${shape.size}px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
      ctx.textBaseline = 'top';
      // A dark halo keeps light text readable over light screenshots, and vice
      // versa, without the user having to think about contrast.
      ctx.lineWidth = Math.max(2, shape.size / 8);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineJoin = 'round';
      ctx.fillStyle = shape.color;
      const lines = shape.text.split('\n');
      lines.forEach((line, index) => {
        const y = shape.at.y + index * shape.size * 1.25;
        ctx.strokeText(line, shape.at.x, y);
        ctx.fillText(line, shape.at.x, y);
      });
      break;
    }

    case 'highlight':
      // `multiply` keeps the underlying text legible through the wash.
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = shape.color;
      ctx.fillRect(shape.rect.x, shape.rect.y, shape.rect.width, shape.rect.height);
      break;

    case 'blur':
      drawBlur(ctx, base, shape.rect, shape.strength);
      break;
  }

  ctx.restore();
}

/** Paints the base image plus every annotation, in order. */
export function renderScene(ctx: Ctx, base: Source, shapes: readonly Shape[]): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(base, 0, 0);
  for (const shape of shapes) drawShape(ctx, shape, base);
}

/** Flattens the current scene to a bitmap — used when applying a crop. */
export function flatten(
  base: ImageBitmap,
  shapes: readonly Shape[],
  crop?: Rect,
): OffscreenCanvas {
  const full = new OffscreenCanvas(base.width, base.height);
  const ctx = full.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is unavailable');
  renderScene(ctx, base, shapes);

  if (!crop) return full;

  const x = Math.max(0, Math.round(crop.x));
  const y = Math.max(0, Math.round(crop.y));
  const width = Math.max(1, Math.min(base.width - x, Math.round(crop.width)));
  const height = Math.max(1, Math.min(base.height - y, Math.round(crop.height)));

  const cropped = new OffscreenCanvas(width, height);
  const cropCtx = cropped.getContext('2d');
  if (!cropCtx) throw new Error('2D canvas context is unavailable');
  cropCtx.drawImage(full, x, y, width, height, 0, 0, width, height);
  return cropped;
}

export const newShapeId = (): string => crypto.randomUUID();
