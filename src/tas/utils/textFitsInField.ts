/**
 * Determines whether text fits inside a template field box using the same
 * typography/wrapping rules as FieldOverlay (off-DOM measurement probe).
 */

import type { FieldLayoutMetrics } from './fieldLayout';
import { FIELD_TEXT_FONT_FAMILY, fieldTextStyle } from './fieldLayout';

/** Smallest display size. The instructor base size is still the maximum. */
export const MIN_FIELD_FONT_SIZE = 1;

/**
 * Android WebSettings minimumFontSize is pinned to 1..72 and defaults to 8.
 * CSS font-size below that floor is laid out at the floor, so the search has
 * to emulate smaller sizes instead of trusting the requested px value.
 */
const ENGINE_MIN_SEARCH_MAX = 72;

const PROBE_ID = 'tas-field-fit-probe';
const ENGINE_MIN_SAMPLE = '00000000000000000000';

let cachedEngineMinFontSize: number | null = null;

/** Drop the cached floor so the next measurement detects it again. */
export function resetEngineMinFontSizeCache(): void {
  cachedEngineMinFontSize = null;
}

export type TextFitsFn = (text: string, layout: FieldLayoutMetrics) => boolean;

/** Copy of a layout at a candidate display size. Does not change the source layout. */
export function layoutAtFontSize(layout: FieldLayoutMetrics, fontSize: number): FieldLayoutMetrics {
  return { ...layout, fontSize };
}

export interface FieldMeasurementBox {
  fontSize: number;
  boxWidth: number;
  boxHeight: number;
  padding: number;
  /** 1 when the engine can paint `fontSize` directly. Below the floor, the paint scale. */
  scale: number;
}

/**
 * Visual scale used to paint `fontSize` when it is below the engine floor.
 * At or above the floor the scale is 1, so desktop keeps a plain font-size.
 */
export function fieldPaintScale(fontSize: number, engineMin: number): number {
  if (!(fontSize > 0) || !(engineMin > fontSize)) return 1;
  return fontSize / engineMin;
}

/**
 * Box the off-DOM probe should measure for a requested display size.
 * Below the engine floor, layout runs at the floor inside a box enlarged by
 * 1/scale. That matches glyphs painted at the floor and then scaled down.
 */
export function measurementBox(
  layout: FieldLayoutMetrics,
  requestedSize: number,
  engineMin: number,
): FieldMeasurementBox {
  const scale = fieldPaintScale(requestedSize, engineMin);
  if (scale === 1) {
    return {
      fontSize: requestedSize,
      boxWidth: layout.boxWidth,
      boxHeight: layout.boxHeight,
      padding: layout.padding,
      scale: 1,
    };
  }
  const floor = engineMin > 0 ? engineMin : MIN_FIELD_FONT_SIZE;
  return {
    fontSize: floor,
    boxWidth: layout.boxWidth / scale,
    boxHeight: layout.boxHeight / scale,
    padding: layout.padding / scale,
    scale,
  };
}

/**
 * Largest CSS px at or below `maxSize` whose sample width is still the 1px width.
 * A flat width means the engine clamped that size up to the same used size.
 * Returns null when the sample has no width (caller must not cache that).
 * Returns 1 when sizes do not grow at all, so a non-laying-out probe stays unscaled.
 */
export function engineMinFromSampleWidths(
  widthAt: (fontSize: number) => number,
  maxSize: number = ENGINE_MIN_SEARCH_MAX,
): number | null {
  const base = widthAt(MIN_FIELD_FONT_SIZE);
  if (base <= 0) return null;
  // One step past the largest floor WebView can pin. If that does not grow,
  // the probe is not laying out font-size and must stay unscaled.
  if (widthAt(maxSize + 1) <= base + 1) return MIN_FIELD_FONT_SIZE;
  if (widthAt(MIN_FIELD_FONT_SIZE + 1) > base + 1) return MIN_FIELD_FONT_SIZE;

  let lo = MIN_FIELD_FONT_SIZE + 1;
  let hi = maxSize;
  let floor = MIN_FIELD_FONT_SIZE;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (widthAt(mid) <= base + 1) {
      floor = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return floor;
}

function getProbe(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;

  let probe = document.getElementById(PROBE_ID) as HTMLDivElement | null;
  if (!probe) {
    probe = document.createElement('div');
    probe.id = PROBE_ID;
    probe.setAttribute('aria-hidden', 'true');
    probe.style.position = 'absolute';
    probe.style.left = '-10000px';
    probe.style.top = '0';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.zIndex = '-1';
    probe.style.setProperty('-webkit-text-size-adjust', '100%');
    probe.style.setProperty('text-size-adjust', '100%');
    document.body.appendChild(probe);
  }
  return probe;
}

function disableTextAutosize(probe: HTMLDivElement): void {
  probe.style.setProperty('-webkit-text-size-adjust', '100%');
  probe.style.setProperty('text-size-adjust', '100%');
}

/** Unwrapped sample width at a CSS font-size. Used only to find the engine floor. */
function measureSampleWidth(probe: HTMLDivElement, fontSize: number): number {
  disableTextAutosize(probe);
  probe.style.fontFamily = FIELD_TEXT_FONT_FAMILY;
  probe.style.fontWeight = '400';
  probe.style.fontSize = `${fontSize}px`;
  probe.style.lineHeight = 'normal';
  probe.style.whiteSpace = 'nowrap';
  probe.style.wordBreak = 'normal';
  probe.style.overflowWrap = 'normal';
  probe.style.width = 'auto';
  probe.style.height = 'auto';
  probe.style.padding = '0';
  probe.style.boxSizing = 'content-box';
  probe.style.transform = 'none';
  probe.textContent = ENGINE_MIN_SAMPLE;
  return probe.scrollWidth;
}

/**
 * Smallest CSS px the engine actually lays out. Desktop is 1.
 * Android WebView is typically 8 unless the host lowered minimumFontSize.
 * A failed measurement is not cached.
 */
export function getEngineMinFontSize(): number {
  if (cachedEngineMinFontSize != null) return cachedEngineMinFontSize;
  const probe = getProbe();
  if (!probe) return MIN_FIELD_FONT_SIZE;
  const detected = engineMinFromSampleWidths((fontSize) => measureSampleWidth(probe, fontSize));
  if (detected == null) return MIN_FIELD_FONT_SIZE;
  cachedEngineMinFontSize = detected;
  return detected;
}

function applyProbeLayout(
  probe: HTMLDivElement,
  layout: FieldLayoutMetrics,
  box: FieldMeasurementBox,
): void {
  const styles = fieldTextStyle({ ...layout, fontSize: box.fontSize, padding: box.padding });
  disableTextAutosize(probe);
  probe.style.width = `${box.boxWidth}px`;
  probe.style.height = `${box.boxHeight}px`;
  probe.style.overflow = 'hidden';
  probe.style.fontFamily = String(styles.fontFamily ?? '');
  probe.style.fontWeight = String(styles.fontWeight ?? '');
  probe.style.fontSize = `${box.fontSize}px`;
  probe.style.lineHeight = String(styles.lineHeight ?? '');
  probe.style.color = String(styles.color ?? '');
  probe.style.padding = `${box.padding}px`;
  probe.style.boxSizing = 'border-box';
  probe.style.whiteSpace = 'pre-wrap';
  probe.style.overflowWrap = 'anywhere';
  probe.style.wordBreak = 'break-word';
  probe.style.transform = 'none';
}

/**
 * Returns true when `text` renders fully inside the field box
 * (no vertical or horizontal overflow under canonical styles).
 */
export function textFitsInField(text: string, layout: FieldLayoutMetrics): boolean {
  if (!text) return true;
  if (layout.contentWidth <= 0 || layout.contentHeight <= 0) return false;

  const probe = getProbe();
  if (!probe) {
    // SSR / non-DOM: be permissive; submit path still clamps when DOM is available.
    return true;
  }

  const box = measurementBox(layout, layout.fontSize, getEngineMinFontSize());
  applyProbeLayout(probe, layout, box);
  probe.textContent = text;

  // 1px of visual tolerance. A scaled measurement box is in pre-scale px.
  const tolerance = 1 / box.scale;
  const fitsHeight = probe.scrollHeight <= box.boxHeight + tolerance;
  const fitsWidth = probe.scrollWidth <= box.boxWidth + tolerance;
  return fitsHeight && fitsWidth;
}

/**
 * True when `text` fits at the minimum display size (1px).
 * Capacity checks use this so a smaller size can still accept the text.
 * The layout's own fontSize (the instructor base) is left unchanged.
 */
export function textFitsAtMinimumFont(
  text: string,
  layout: FieldLayoutMetrics,
  fits: TextFitsFn = textFitsInField,
): boolean {
  return fits(text, layoutAtFontSize(layout, MIN_FIELD_FONT_SIZE));
}

/**
 * Largest font size at which `text` fits, from 1px through `layout.fontSize`.
 * `layout.fontSize` is the instructor base and is never written back.
 * Empty text uses the base size. If nothing fits, the result is 1px
 * (or the base itself when the base is already at or below 1px).
 */
export function resolveFittingFontSize(
  text: string,
  layout: FieldLayoutMetrics,
  fits: TextFitsFn = textFitsInField,
): number {
  const base = layout.fontSize;
  if (!text) return base;
  if (!(base > MIN_FIELD_FONT_SIZE)) return base;
  if (fits(text, layoutAtFontSize(layout, base))) return base;

  const floored = Math.floor(base);
  let hi = floored >= base ? floored - 1 : floored;
  if (hi < MIN_FIELD_FONT_SIZE) return MIN_FIELD_FONT_SIZE;

  let lo = MIN_FIELD_FONT_SIZE;
  let best = MIN_FIELD_FONT_SIZE;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(text, layoutAtFontSize(layout, mid))) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}
