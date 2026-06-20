import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// ─── Read the CSS file once ────────────────────────────────────────────────
const cssPath = join(__dirname, '../index.css');
const cssContent = readFileSync(cssPath, 'utf-8');

// ─── Configuration ─────────────────────────────────────────────────────────
const THEMES = [
  'terminal', 'synthwave', 'light', 'ocean', 'forest', 'fire',
  'royal', 'sakura', 'mint', 'berry', 'paper', 'aurora',
] as const;

const DARK_THEMES = THEMES.filter((t) => t !== 'paper');

const REQUIRED_VARS = [
  '--bg-primary',
  '--bg-secondary',
  '--bg-tertiary',
  '--bg-card',
  '--bg-card-hover',
  '--bg-glass',
  '--bg-glass-hover',
  '--bg-input',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--accent-dim',
  '--accent-glow',
  '--border-light',
  '--border-medium',
  '--border-accent',
  '--border-glow',
  '--danger',
  '--danger-bg',
  '--success',
  '--success-dim',
  '--warning',
  '--warning-dim',
  '--shadow-sm',
  '--shadow-md',
  '--shadow-lg',
  '--shadow-glow',
  '--shadow-glow-strong',
  '--shadow-glow-intense',
  '--grid-color',
  '--color-3',
  '--color-4',
  '--color-5',
  '--glass-bg',
  '--glass-bg-hover',
  '--glass-border',
  '--glass-shine',
] as const;

/**
 * Extract the content of the FIRST [data-theme="xxx"] { ... } block
 * by finding the opening selector and counting braces to find the matching close.
 * This correctly handles nested braces (e.g. media queries inside blocks).
 */
function extractThemeBlock(theme: string): string | null {
  const selector = `[data-theme="${theme}"]`;
  const startIndex = cssContent.indexOf(selector);
  if (startIndex === -1) return null;

  // Find the opening brace after the selector
  const braceStart = cssContent.indexOf('{', startIndex);
  if (braceStart === -1) return null;

  let depth = 0;
  let i = braceStart;
  for (; i < cssContent.length; i++) {
    if (cssContent[i] === '{') depth++;
    else if (cssContent[i] === '}') {
      depth--;
      if (depth === 0) break;
    }
  }

  if (depth !== 0) return null;

  // Return content between the opening and closing braces
  return cssContent.substring(braceStart + 1, i);
}

/** Find ALL [data-theme="xxx"] block contents (for themes with multiple blocks) */
function findAllThemeBlocks(theme: string): string[] {
  const selector = `[data-theme="${theme}"]`;
  const results: string[] = [];
  let searchFrom = 0;

  while (true) {
    const idx = cssContent.indexOf(selector, searchFrom);
    if (idx === -1) break;

    const braceStart = cssContent.indexOf('{', idx);
    if (braceStart === -1) break;

    let depth = 0;
    let i = braceStart;
    for (; i < cssContent.length; i++) {
      if (cssContent[i] === '{') depth++;
      else if (cssContent[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }

    if (depth === 0) {
      results.push(cssContent.substring(braceStart + 1, i));
    }
    searchFrom = i + 1;
  }

  return results;
}

/** Check if a specific CSS variable is declared inside a block */
function hasVariable(block: string, varName: string): boolean {
  // Use lookbehind to ensure varName starts at a line/beginning or after whitespace/brace/semicolon
  // Avoid \b because '-' is not a word character, so \b won't match before '--'
  const escaped = varName.replace('-', '\\-');
  return new RegExp(`(?:^|[\\s;{])${escaped}\\s*:`).test(block);
}

/** Extract the value of a CSS variable from a block */
function getVariableValue(block: string, varName: string): string | null {
  const escaped = varName.replace('-', '\\-');
  const regex = new RegExp(`${escaped}\\s*:\\s*([^;]+)\\s*;`);
  const match = block.match(regex);
  return match ? match[1].trim() : null;
}

/** Extract the global [data-theme] (no ="xxx") block content */
function _extractGlobalDataThemeBlock(): string | null {
  const selector = '[data-theme]';
  let searchFrom = 0;

  while (true) {
    const idx = cssContent.indexOf(selector, searchFrom);
    if (idx === -1) return null;

    // Make sure this is NOT [data-theme="xxx"] — we want the bare [data-theme]
    const nextChar = cssContent[idx + selector.length];
    if (nextChar === '=' || nextChar === '"') {
      searchFrom = idx + 1;
      continue;
    }

    const braceStart = cssContent.indexOf('{', idx);
    if (braceStart === -1) return null;

    let depth = 0;
    let i = braceStart;
    for (; i < cssContent.length; i++) {
      if (cssContent[i] === '{') depth++;
      else if (cssContent[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }

    if (depth === 0) {
      return cssContent.substring(braceStart + 1, i);
    }
    searchFrom = i + 1;
  }
}

/** Extract all backdrop-filter blur values from a CSS block */
function _extractBlurValues(block: string): number[] {
  const values: number[] = [];
  const regex = /backdrop-filter:\s*blur\((\d+)px\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    values.push(parseInt(match[1], 10));
  }
  return values;
}

// ════════════════════════════════════════════════════════════════════════════
//  TOP-LEVEL: Structural existence tests
// ════════════════════════════════════════════════════════════════════════════
describe('ThemeCSSVariables – Structural existence', () => {
  it('global [data-theme] rule exists with glassmorphism properties', () => {
    expect(cssContent).toContain('[data-theme]');
    expect(cssContent).toContain('backdrop-filter: blur(12px)');
  });

  it('paper theme override block exists (separate from variable definition)', () => {
    const paperBlocks = findAllThemeBlocks('paper');
    expect(paperBlocks.length).toBeGreaterThanOrEqual(2);
  });

  it.each(DARK_THEMES)('dark theme "%s" has a per-theme glass override block', (theme) => {
    const blocks = findAllThemeBlocks(theme);
    expect(blocks.length).toBeGreaterThanOrEqual(2);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  PER-THEME: Variable completeness & value sanity
// ════════════════════════════════════════════════════════════════════════════
describe.each(THEMES)('Theme: %s', (theme) => {
  const block = extractThemeBlock(theme);

  it('has a [data-theme] block with variable definitions', () => {
    expect(block).not.toBeNull();
    expect(block!.length).toBeGreaterThan(100);
  });

  describe('required CSS variables are present', () => {
    it.each(REQUIRED_VARS)('contains required variable %s', (varName) => {
      expect(hasVariable(block!, varName)).toBe(true);
    });
  });

  describe('--bg-glass value sanity', () => {
    const bgGlassValue = getVariableValue(block!, '--bg-glass');

    it('does not contain double-closing-paren syntax error (e.g. ")0.06)")', () => {
      expect(bgGlassValue).not.toMatch(/\)\d+\.\d+\)/);
      expect(bgGlassValue).not.toContain(')0.06)');
      expect(bgGlassValue).not.toContain(')0.55)');
      expect(bgGlassValue).not.toContain(')0.03)');
      expect(bgGlassValue).not.toContain(')0.04)');
      expect(bgGlassValue).not.toContain(')0.05)');
      expect(bgGlassValue).not.toContain(')0.07)');
    });

    it('is a valid rgba() or hex format', () => {
      if (bgGlassValue) {
        const isValid =
          /^rgba?\(/.test(bgGlassValue) ||
          /^#[0-9a-fA-F]{3,8}$/.test(bgGlassValue);
        expect(isValid).toBe(true);
      }
    });
  });

  describe('--bg-card opacity range', () => {
    const bgCardValue = getVariableValue(block!, '--bg-card');

    it('opacity is within valid range (0.03 to 0.70)', () => {
      if (bgCardValue?.startsWith('rgba(')) {
        const opacityMatch = bgCardValue.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)/);
        if (opacityMatch) {
          const opacity = parseFloat(opacityMatch[1]);
          expect(opacity).toBeGreaterThanOrEqual(0.03);
          expect(opacity).toBeLessThanOrEqual(0.70);
        }
      }
    });
  });
});
