import type { FieldLayoutMetrics } from './fieldLayout';
import {
  engineMinFromSampleWidths,
  measurementBox,
  resetEngineMinFontSizeCache,
  resolveFittingFontSize,
  textFitsAtMinimumFont,
  textFitsInField,
} from './textFitsInField';

const layout: FieldLayoutMetrics = {
  fieldId: 'f1',
  boxWidth: 80,
  boxHeight: 30,
  contentWidth: 76,
  contentHeight: 26,
  fontSize: 12,
  fontFamily: 'Helvetica, Arial, sans-serif',
  fontWeight: 400,
  lineHeight: 1.3,
  padding: 2,
  color: '#111827',
};

describe('measurementBox', () => {
  const floorLayout: FieldLayoutMetrics = { ...layout, fontSize: 12 };

  it('keeps the box when the requested size is at or above the engine floor', () => {
    expect(measurementBox(floorLayout, 12, 8)).toEqual({
      fontSize: 12,
      boxWidth: 80,
      boxHeight: 30,
      padding: 2,
      scale: 1,
    });
    expect(measurementBox(floorLayout, 8, 8)).toEqual({
      fontSize: 8,
      boxWidth: 80,
      boxHeight: 30,
      padding: 2,
      scale: 1,
    });
  });

  it('lays out at the floor in an enlarged box when the requested size is below it', () => {
    const box = measurementBox(floorLayout, 4, 8);
    expect(box.fontSize).toBe(8);
    expect(box.scale).toBeCloseTo(0.5);
    expect(box.boxWidth).toBeCloseTo(160);
    expect(box.boxHeight).toBeCloseTo(60);
    expect(box.padding).toBeCloseTo(4);
  });

  it('does not enlarge on desktop where the floor is 1px', () => {
    const box = measurementBox(floorLayout, 1, 1);
    expect(box.scale).toBe(1);
    expect(box.fontSize).toBe(1);
    expect(box.boxWidth).toBe(layout.boxWidth);
    expect(box.boxHeight).toBe(layout.boxHeight);
    expect(box.padding).toBe(layout.padding);
  });
});

describe('engineMinFromSampleWidths', () => {
  const clamped = (floor: number) => (size: number) => Math.max(size, floor) * 10;

  it('returns 1 when each CSS px changes the layout width', () => {
    expect(engineMinFromSampleWidths(clamped(1))).toBe(1);
  });

  it('returns the WebView floor when smaller CSS sizes share one width', () => {
    expect(engineMinFromSampleWidths(clamped(8))).toBe(8);
  });

  it('finds a floor at the top of the WebView range', () => {
    expect(engineMinFromSampleWidths(clamped(72))).toBe(72);
  });

  it('does not invent a floor when the sample has no width', () => {
    expect(engineMinFromSampleWidths(() => 0)).toBeNull();
  });

  it('returns 1 when the width never grows', () => {
    expect(engineMinFromSampleWidths(() => 40)).toBe(1);
  });
});

describe('textFitsInField', () => {
  afterEach(() => {
    resetEngineMinFontSizeCache();
    const probe = document.getElementById('tas-field-fit-probe');
    if (probe) { probe.remove(); }
  });

  it('returns true for empty text', () => {
    expect(textFitsInField('', layout)).toBe(true);
  });

  it('returns true when probe reports no overflow', () => {
    // First call creates the probe; then override scroll metrics.
    textFitsInField('x', layout);
    const probe = document.getElementById('tas-field-fit-probe') as HTMLDivElement;
    Object.defineProperty(probe, 'scrollHeight', { configurable: true, get: () => 20 });
    Object.defineProperty(probe, 'scrollWidth', { configurable: true, get: () => 40 });
    expect(textFitsInField('hello', layout)).toBe(true);
  });

  it('returns false when probe height overflows', () => {
    textFitsInField('x', layout);
    const probe = document.getElementById('tas-field-fit-probe') as HTMLDivElement;
    Object.defineProperty(probe, 'scrollHeight', { configurable: true, get: () => 100 });
    Object.defineProperty(probe, 'scrollWidth', { configurable: true, get: () => 40 });
    expect(textFitsInField('too much text', layout)).toBe(false);
  });

  it('measures a size below the engine floor in the enlarged box', () => {
    textFitsInField('x', layout);
    resetEngineMinFontSizeCache();
    const probe = document.getElementById('tas-field-fit-probe') as HTMLDivElement;
    Object.defineProperty(probe, 'scrollWidth', {
      configurable: true,
      get() {
        const size = parseFloat(probe.style.fontSize) || 1;
        if (probe.style.whiteSpace === 'nowrap') { return Math.max(size, 8) * 10; }
        return 40;
      },
    });
    Object.defineProperty(probe, 'scrollHeight', {
      configurable: true,
      get() {
        if (probe.style.whiteSpace === 'nowrap') { return 10; }
        // Fits the enlarged 60px box, not the original 30px box.
        return 50;
      },
    });

    const belowFloor = { ...layout, fontSize: 4 };
    expect(textFitsInField('below floor', belowFloor)).toBe(true);
    expect(probe.style.fontSize).toBe('8px');
    expect(parseFloat(probe.style.height)).toBeCloseTo(60);
    expect(parseFloat(probe.style.width)).toBeCloseTo(160);
    expect(belowFloor.fontSize).toBe(4);
  });

  it('returns false when probe width overflows', () => {
    textFitsInField('x', layout);
    const probe = document.getElementById('tas-field-fit-probe') as HTMLDivElement;
    Object.defineProperty(probe, 'scrollHeight', { configurable: true, get: () => 20 });
    Object.defineProperty(probe, 'scrollWidth', { configurable: true, get: () => 200 });
    expect(textFitsInField('yyyyyyyyyyyyyyyyyyyy', layout)).toBe(false);
  });
});

describe('resolveFittingFontSize', () => {
  const baseLayout: FieldLayoutMetrics = { ...layout, fontSize: 8 };

  it('returns the base size for empty text without measuring', () => {
    const fits = jest.fn(() => false);
    expect(resolveFittingFontSize('', baseLayout, fits)).toBe(8);
    expect(fits).not.toHaveBeenCalled();
    expect(baseLayout.fontSize).toBe(8);
  });

  it('keeps the base size when the text fits', () => {
    const fits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 8;
    expect(resolveFittingFontSize('hi', baseLayout, fits)).toBe(8);
    expect(baseLayout.fontSize).toBe(8);
  });

  it('steps down only as far as needed', () => {
    const fits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 5;
    expect(resolveFittingFontSize('long', baseLayout, fits)).toBe(5);
  });

  it('uses a larger size again when the text is shortened', () => {
    const longFits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 5;
    const shortFits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 8;
    expect(resolveFittingFontSize('long response', baseLayout, longFits)).toBe(5);
    expect(resolveFittingFontSize('short', baseLayout, shortFits)).toBe(8);
  });

  it('never exceeds a base of 4', () => {
    const small = { ...baseLayout, fontSize: 4 };
    expect(resolveFittingFontSize('a', small, () => true)).toBe(4);
    expect(small.fontSize).toBe(4);
  });

  it('returns 1 when only 1px fits', () => {
    const fits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 1;
    expect(resolveFittingFontSize('long', baseLayout, fits)).toBe(1);
  });

  it('returns 1 when even 1px does not fit', () => {
    expect(resolveFittingFontSize('long', baseLayout, () => false)).toBe(1);
    expect(baseLayout.fontSize).toBe(8);
  });

  it('returns a non-integer base when the text fits at that size', () => {
    const fractional = { ...baseLayout, fontSize: 12.5 };
    const fits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 12.5;
    expect(resolveFittingFontSize('a', fractional, fits)).toBe(12.5);
  });

  it('searches integers below a non-integer base', () => {
    const fractional = { ...baseLayout, fontSize: 12.5 };
    const fits = (_text: string, candidate: FieldLayoutMetrics) => candidate.fontSize <= 12;
    expect(resolveFittingFontSize('a', fractional, fits)).toBe(12);
  });

  it('checks capacity at 1px and does not change the base size', () => {
    const seen: number[] = [];
    const fits = (_text: string, candidate: FieldLayoutMetrics) => {
      seen.push(candidate.fontSize);
      return true;
    };
    expect(textFitsAtMinimumFont('abc', baseLayout, fits)).toBe(true);
    expect(seen).toEqual([1]);
    expect(baseLayout.fontSize).toBe(8);
  });
});
