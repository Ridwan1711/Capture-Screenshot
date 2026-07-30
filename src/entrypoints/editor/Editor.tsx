import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PALETTE,
  flatten,
  newShapeId,
  normalizeRect,
  renderScene,
  type Point,
  type Shape,
  type ToolId,
} from '@/lib/annotations';
import { deleteDraft, getDraft } from '@/lib/drafts';
import { buildFilename } from '@/lib/format';
import { EXTENSION, MIME } from '@/lib/image';
import { copyImageToClipboard, saveBlob } from '@/lib/save';
import { getSettings, type Settings } from '@/lib/settings';
import type { ImageDraft, ImageFormat, Rect } from '@/lib/types';
import { Button, IconButton, Segmented, Slider, Spinner, Toast, cx, useToast } from '@/ui/components';
import { useI18n } from '@/ui/i18n';
import type { MessageKey } from '@/lib/i18n';
import {
  IconArrow,
  IconBlur,
  IconCopy,
  IconCrop,
  IconCursor,
  IconDownload,
  IconEllipse,
  IconHighlight,
  IconLine,
  IconPen,
  IconRedo,
  IconSquare,
  IconText,
  IconTrash,
  IconUndo,
} from '@/ui/icons';

/** One undoable step. `baseIndex` changes only when a crop is applied. */
interface HistoryEntry {
  baseIndex: number;
  shapes: Shape[];
}

const TOOLS: { id: ToolId; icon: React.ReactNode; label: MessageKey }[] = [
  { id: 'select', icon: <IconCursor />, label: 'toolSelect' },
  { id: 'crop', icon: <IconCrop />, label: 'toolCrop' },
  { id: 'arrow', icon: <IconArrow />, label: 'toolArrow' },
  { id: 'rect', icon: <IconSquare />, label: 'toolBox' },
  { id: 'ellipse', icon: <IconEllipse />, label: 'toolEllipse' },
  { id: 'line', icon: <IconLine />, label: 'toolLine' },
  { id: 'pen', icon: <IconPen />, label: 'toolPen' },
  { id: 'text', icon: <IconText />, label: 'toolText' },
  { id: 'highlight', icon: <IconHighlight />, label: 'toolHighlight' },
  { id: 'blur', icon: <IconBlur />, label: 'toolBlur' },
];

export function Editor() {
  const { t } = useI18n();
  const { toast, show } = useToast();

  const [draft, setDraft] = useState<ImageDraft | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [missing, setMissing] = useState(false);
  const [format, setFormat] = useState<ImageFormat>('webp');
  const [saving, setSaving] = useState(false);

  // `bases[0]` is the capture; each applied crop appends a new flattened base.
  const [bases, setBases] = useState<ImageBitmap[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([{ baseIndex: 0, shapes: [] }]);
  const [step, setStep] = useState(0);

  const [tool, setTool] = useState<ToolId>('arrow');
  const [color, setColor] = useState<string>(PALETTE[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(28);
  const [blurStrength, setBlurStrength] = useState(12);

  const [preview, setPreview] = useState<Shape | null>(null);
  const [pendingCrop, setPendingCrop] = useState<Rect | null>(null);
  const [textDraft, setTextDraft] = useState<{ at: Point; value: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const entry = history[step] ?? { baseIndex: 0, shapes: [] };
  const base = bases[entry.baseIndex] ?? null;
  const shapes = entry.shapes;

  // ── Load the draft ────────────────────────────────────────────────────────
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('draft');
    if (!id) {
      setMissing(true);
      return;
    }

    let cancelled = false;
    void (async () => {
      const [stored, loadedSettings] = await Promise.all([getDraft(id), getSettings()]);
      if (cancelled) return;

      if (!stored || stored.kind !== 'image') {
        setMissing(true);
        return;
      }
      const bitmap = await createImageBitmap(stored.blob);
      if (cancelled) {
        bitmap.close();
        return;
      }
      setDraft(stored);
      setSettings(loadedSettings);
      setFormat(loadedSettings.imageFormat);
      setBases([bitmap]);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (draft) document.title = `${t('editorTitle')} — Capture`;
  }, [draft, t]);

  // ── Painting ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !base) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = base.width;
    canvas.height = base.height;
    renderScene(ctx, base, preview ? [...shapes, preview] : shapes);

    if (pendingCrop) drawCropMask(ctx, canvas, pendingCrop);
  }, [base, shapes, preview, pendingCrop]);

  // ── History ───────────────────────────────────────────────────────────────
  const commit = useCallback(
    (next: Partial<HistoryEntry>) => {
      setHistory((current) => {
        const truncated = current.slice(0, step + 1);
        const previous = truncated[truncated.length - 1] ?? { baseIndex: 0, shapes: [] };
        return [...truncated, { ...previous, ...next }];
      });
      setStep((value) => value + 1);
    },
    [step],
  );

  const undo = useCallback(() => setStep((value) => Math.max(0, value - 1)), []);
  const redo = useCallback(
    () => setStep((value) => Math.min(history.length - 1, value + 1)),
    [history.length],
  );

  const addShape = useCallback(
    (shape: Shape) => commit({ shapes: [...shapes, shape] }),
    [commit, shapes],
  );

  const clearAll = useCallback(() => commit({ shapes: [] }), [commit]);

  // ── Pointer handling ──────────────────────────────────────────────────────

  /** Screen coordinates -> image pixels, accounting for the CSS-scaled canvas. */
  const toImagePoint = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  };

  const startPoint = useRef<Point>({ x: 0, y: 0 });

  const buildShape = (from: Point, to: Point): Shape | null => {
    const id = newShapeId();
    switch (tool) {
      case 'arrow':
        return { id, type: 'arrow', from, to, color, width: strokeWidth };
      case 'line':
        return { id, type: 'line', from, to, color, width: strokeWidth };
      case 'rect':
        return { id, type: 'rect', rect: normalizeRect(from, to), color, width: strokeWidth };
      case 'ellipse':
        return { id, type: 'ellipse', rect: normalizeRect(from, to), color, width: strokeWidth };
      case 'highlight':
        return { id, type: 'highlight', rect: normalizeRect(from, to), color };
      case 'blur':
        return { id, type: 'blur', rect: normalizeRect(from, to), strength: blurStrength };
      default:
        return null;
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'select' || !base) return;
    const point = toImagePoint(event);

    if (tool === 'text') {
      setTextDraft({ at: point, value: '' });
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    startPoint.current = point;

    if (tool === 'pen') {
      setPreview({ id: newShapeId(), type: 'pen', points: [point], color, width: strokeWidth });
    } else if (tool === 'crop') {
      setPendingCrop({ x: point.x, y: point.y, width: 0, height: 0 });
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const point = toImagePoint(event);

    if (tool === 'crop') {
      setPendingCrop(normalizeRect(startPoint.current, point));
      return;
    }
    if (tool === 'pen') {
      setPreview((current) =>
        current && current.type === 'pen'
          ? { ...current, points: [...current.points, point] }
          : current,
      );
      return;
    }
    setPreview(buildShape(startPoint.current, point));
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);

    if (tool === 'crop') return; // waits for Apply

    const shape = preview;
    setPreview(null);
    if (!shape) return;

    // Discard accidental taps that produced nothing meaningful.
    const tooSmall =
      (shape.type === 'pen' && shape.points.length < 2) ||
      ('rect' in shape && shape.rect.width < 3 && shape.rect.height < 3) ||
      ('from' in shape &&
        Math.hypot(shape.to.x - shape.from.x, shape.to.y - shape.from.y) < 5);
    if (tooSmall) return;

    addShape(shape);
  };

  // ── Crop ──────────────────────────────────────────────────────────────────
  const applyCrop = async () => {
    if (!base || !pendingCrop || pendingCrop.width < 4 || pendingCrop.height < 4) return;
    // Flattening bakes the annotations in, which keeps cropped coordinates
    // simple: the new base *is* what you saw.
    const cropped = flatten(base, shapes, pendingCrop);
    const bitmap = cropped.transferToImageBitmap();
    const nextIndex = bases.length;
    setBases((current) => [...current, bitmap]);
    commit({ baseIndex: nextIndex, shapes: [] });
    setPendingCrop(null);
    setTool('select');
  };

  // ── Text ──────────────────────────────────────────────────────────────────
  const commitText = () => {
    if (!textDraft) return;
    const value = textDraft.value.trim();
    setTextDraft(null);
    if (!value) return;
    addShape({
      id: newShapeId(),
      type: 'text',
      at: textDraft.at,
      text: value,
      color,
      size: fontSize,
    });
  };

  // ── Export ────────────────────────────────────────────────────────────────
  const render = useCallback(
    async (target: ImageFormat): Promise<Blob> => {
      if (!base) throw new Error('Nothing to export');
      const canvas = flatten(base, shapes);
      return canvas.convertToBlob(
        target === 'png'
          ? { type: MIME.png }
          : { type: MIME.webp, quality: settings?.webpQuality ?? 0.92 },
      );
    },
    [base, shapes, settings],
  );

  const onDownload = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const blob = await render(format);
      await saveBlob(
        blob,
        buildFilename({
          prefix: settings?.filenamePrefix ?? 'Capture',
          title: draft.sourceTitle,
          url: draft.sourceUrl,
          extension: EXTENSION[format],
        }),
      );
      // The file is on disk now; the scratch copy has done its job (ADR-0004).
      await deleteDraft(draft.id);
      show(t('saved'));
    } catch {
      show(t('saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const onCopy = async () => {
    try {
      await copyImageToClipboard(await render('png'));
      show(t('copied'));
    } catch {
      show(t('copyFailed'), 'error');
    }
  };

  // ── Keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === 'Escape') {
        setPendingCrop(null);
        setTextDraft(null);
        setPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  if (missing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-lg font-semibold text-text">{t('draftMissing')}</h1>
        <p className="text-sm text-muted">{t('draftMissingHint')}</p>
      </main>
    );
  }

  if (!base) {
    return (
      <main className="flex min-h-screen items-center justify-center gap-2 text-sm text-muted">
        <Spinner /> {t('loading')}
      </main>
    );
  }

  const showsStroke = ['arrow', 'rect', 'ellipse', 'line', 'pen'].includes(tool);
  const showsColor = showsStroke || tool === 'text' || tool === 'highlight';

  return (
    <div className="flex h-screen flex-col bg-bg">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <h1 className="mr-auto flex items-center gap-2 text-sm font-semibold text-text">
          <img src="/icon/32.png" alt="" width={18} height={18} className="rounded" />
          {t('editorTitle')}
          <span className="font-normal text-muted">
            {base.width} × {base.height}
          </span>
        </h1>

        <IconButton label={t('undo')} onClick={undo} disabled={step === 0}>
          <IconUndo />
        </IconButton>
        <IconButton label={t('redo')} onClick={redo} disabled={step >= history.length - 1}>
          <IconRedo />
        </IconButton>
        <IconButton label={t('clearAll')} onClick={clearAll} disabled={shapes.length === 0}>
          <IconTrash />
        </IconButton>

        <div className="mx-1 h-6 w-px bg-border" />

        <Segmented
          value={format}
          onChange={setFormat}
          options={[
            { value: 'webp', label: 'WebP' },
            { value: 'png', label: 'PNG' },
          ]}
        />
        <Button onClick={onCopy}>
          <IconCopy /> {t('copyImage')}
        </Button>
        <Button variant="primary" onClick={onDownload} disabled={saving}>
          {saving ? <Spinner className="h-4 w-4" /> : <IconDownload />} {t('download')}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav
          aria-label={t('editorTitle')}
          className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border py-2"
        >
          {TOOLS.map(({ id, icon, label }) => (
            <IconButton
              key={id}
              label={t(label)}
              active={tool === id}
              onClick={() => {
                setTool(id);
                setPendingCrop(null);
              }}
            >
              {icon}
            </IconButton>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <ToolOptions
            tool={tool}
            showsColor={showsColor}
            showsStroke={showsStroke}
            color={color}
            onColor={setColor}
            strokeWidth={strokeWidth}
            onStrokeWidth={setStrokeWidth}
            fontSize={fontSize}
            onFontSize={setFontSize}
            blurStrength={blurStrength}
            onBlurStrength={setBlurStrength}
            pendingCrop={pendingCrop}
            onApplyCrop={() => void applyCrop()}
            onCancelCrop={() => setPendingCrop(null)}
          />

          <div className="relative min-h-0 flex-1 overflow-auto p-4">
            <div className="relative mx-auto w-fit">
              <canvas
                ref={canvasRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                style={{ maxWidth: '100%', maxHeight: 'calc(100vh - 190px)' }}
                className={cx(
                  'checkerboard block h-auto rounded shadow-panel',
                  tool === 'select' ? 'cursor-default' : 'cursor-crosshair',
                )}
              />
              {textDraft ? (
                <TextInput
                  draft={textDraft}
                  canvas={canvasRef.current}
                  color={color}
                  fontSize={fontSize}
                  onChange={(value) => setTextDraft({ ...textDraft, value })}
                  onCommit={commitText}
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {toast ? <Toast message={toast.message} tone={toast.tone} /> : null}
    </div>
  );
}

/** Dims everything outside the pending crop so the keep-area reads clearly. */
function drawCropMask(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  crop: Rect,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(9, 11, 16, 0.55)';
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  // A reversed inner path punches the hole via the even-odd fill rule.
  ctx.rect(crop.x + crop.width, crop.y, -crop.width, crop.height);
  ctx.fill('evenodd');
  ctx.strokeStyle = '#7c74f0';
  ctx.lineWidth = Math.max(2, canvas.width / 500);
  ctx.strokeRect(crop.x, crop.y, crop.width, crop.height);
  ctx.restore();
}

function ToolOptions({
  tool,
  showsColor,
  showsStroke,
  color,
  onColor,
  strokeWidth,
  onStrokeWidth,
  fontSize,
  onFontSize,
  blurStrength,
  onBlurStrength,
  pendingCrop,
  onApplyCrop,
  onCancelCrop,
}: {
  tool: ToolId;
  showsColor: boolean;
  showsStroke: boolean;
  color: string;
  onColor: (value: string) => void;
  strokeWidth: number;
  onStrokeWidth: (value: number) => void;
  fontSize: number;
  onFontSize: (value: number) => void;
  blurStrength: number;
  onBlurStrength: (value: number) => void;
  pendingCrop: Rect | null;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex min-h-[46px] flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-4 py-2 text-xs">
      {showsColor ? (
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-muted">{t('labelColor')}</span>
          <div className="flex gap-1">
            {PALETTE.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={swatch}
                aria-pressed={color === swatch}
                onClick={() => onColor(swatch)}
                style={{ background: swatch }}
                className={cx(
                  'h-5 w-5 rounded-full border transition-transform',
                  color === swatch
                    ? 'scale-110 border-text ring-2 ring-accent'
                    : 'border-border hover:scale-105',
                )}
              />
            ))}
          </div>
        </div>
      ) : null}

      {showsStroke ? (
        <label className="flex items-center gap-2">
          <span className="whitespace-nowrap text-muted">{t('labelStroke')}</span>
          <Slider
            value={strokeWidth}
            min={1}
            max={24}
            onChange={onStrokeWidth}
            aria-label={t('labelStroke')}
          />
          <span className="w-6 tabular-nums text-muted">{strokeWidth}</span>
        </label>
      ) : null}

      {tool === 'text' ? (
        <label className="flex items-center gap-2">
          <span className="whitespace-nowrap text-muted">{t('labelFontSize')}</span>
          <Slider
            value={fontSize}
            min={12}
            max={96}
            onChange={onFontSize}
            aria-label={t('labelFontSize')}
          />
          <span className="w-6 tabular-nums text-muted">{fontSize}</span>
        </label>
      ) : null}

      {tool === 'blur' ? (
        <>
          <label className="flex items-center gap-2">
            <span className="whitespace-nowrap text-muted">{t('labelBlurStrength')}</span>
            <Slider
              value={blurStrength}
              min={4}
              max={40}
              onChange={onBlurStrength}
              aria-label={t('labelBlurStrength')}
            />
            <span className="w-6 tabular-nums text-muted">{blurStrength}</span>
          </label>
          <span className="text-muted">{t('blurHint')}</span>
        </>
      ) : null}

      {tool === 'crop' ? (
        <div className="flex items-center gap-2">
          <span className="text-muted">{t('cropHint')}</span>
          <Button
            size="sm"
            variant="primary"
            onClick={onApplyCrop}
            disabled={!pendingCrop || pendingCrop.width < 4}
          >
            {t('applyCrop')}
          </Button>
          <Button size="sm" onClick={onCancelCrop} disabled={!pendingCrop}>
            {t('cancelCrop')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Inline text entry, positioned over the canvas at the point that was clicked. */
function TextInput({
  draft,
  canvas,
  color,
  fontSize,
  onChange,
  onCommit,
}: {
  draft: { at: Point; value: string };
  canvas: HTMLCanvasElement | null;
  color: string;
  fontSize: number;
  onChange: (value: string) => void;
  onCommit: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  // The canvas is CSS-scaled, so image coordinates must be scaled back down.
  const scale = useMemo(() => {
    if (!canvas) return 1;
    const box = canvas.getBoundingClientRect();
    return box.width / canvas.width || 1;
  }, [canvas]);

  return (
    <textarea
      ref={ref}
      value={draft.value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onCommit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          onCommit();
        }
      }}
      rows={1}
      spellCheck={false}
      style={{
        left: draft.at.x * scale,
        top: draft.at.y * scale,
        color,
        fontSize: fontSize * scale,
        lineHeight: 1.25,
      }}
      className="absolute z-10 min-w-[8ch] resize-none overflow-hidden rounded border-2 border-accent bg-black/45 px-1 font-semibold outline-none"
    />
  );
}
