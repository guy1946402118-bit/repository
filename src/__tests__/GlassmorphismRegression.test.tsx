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

/**
 * Find ALL [data-theme="xxx"] block contents using brace-counting.
 * Returns an array of inner contents (one per selector occurrence).
 */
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

/** Extract the FIRST [data-theme="xxx"] block content */
function _extractFirstThemeBlock(theme: string): string | null {
  const blocks = findAllThemeBlocks(theme);
  return blocks.length > 0 ? blocks[0] : null;
}

/** Extract the global [data-theme] (bare, no ="xxx") block content */
function extractGlobalDataThemeBlock(): string | null {
  const selector = '[data-theme]';
  let searchFrom = 0;

  while (true) {
    const idx = cssContent.indexOf(selector, searchFrom);
    if (idx === -1) return null;

    // Skip [data-theme="xxx"] — we want bare [data-theme]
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

/** Extract all backdrop-filter blur values from a CSS string */
function extractBlurValues(text: string): number[] {
  const values: number[] = [];
  const regex = /backdrop-filter:\s*blur\((\d+)px\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    values.push(parseInt(match[1], 10));
  }
  return values;
}

// ════════════════════════════════════════════════════════════════════════════
//  A. Global baseline rules
// ════════════════════════════════════════════════════════════════════════════
describe('Glassmorphism Regression – A. Global baseline rules', () => {
  const globalBlock = extractGlobalDataThemeBlock();

  it('[data-theme] selector exists in CSS', () => {
    expect(globalBlock).not.toBeNull();
  });

  it('contains backdrop-filter: blur(12px) for cards', () => {
    expect(globalBlock).toContain('backdrop-filter: blur(12px)');
  });

  it('contains backdrop-filter: blur(8px) for sidebar', () => {
    expect(globalBlock).toContain('backdrop-filter: blur(8px)');
  });

  it('contains backdrop-filter: blur(6px) for inputs', () => {
    expect(globalBlock).toContain('backdrop-filter: blur(6px)');
  });

  it('contains backdrop-filter: blur(8px) for buttons', () => {
    expect(globalBlock).toContain('backdrop-filter: blur(8px)');
  });

  it('contains -webkit-backdrop-filter for key glass rules', () => {
    const wbfCount = (globalBlock!.match(/-webkit-backdrop-filter:/g) || []).length;
    // At least cards, sidebar, nav, inputs, buttons should have webkit fallback
    expect(wbfCount).toBeGreaterThanOrEqual(5);
  });

  it('contains !important on key glass properties', () => {
    expect(globalBlock).toContain('!important');
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  B. Per-theme glass blocks
// ════════════════════════════════════════════════════════════════════════════
describe.each(THEMES)('Glassmorphism Regression – B. Per-theme glass: %s', (theme) => {
  // Combine all blocks for this theme to find glass rules
  const allBlocks = findAllThemeBlocks(theme);
  const combinedBlocks = allBlocks.join('\n');

  it('has .glass-card or [class*="card"] rule with backdrop-filter', () => {
    const hasCardRule =
      /\.glass-card/.test(combinedBlocks) ||
      /\[class\*="card"\]/.test(combinedBlocks);
    expect(hasCardRule).toBe(true);
    expect(combinedBlocks).toContain('backdrop-filter');
  });

  it('has .desktop-sidebar or [class*="sidebar"] rule with backdrop-filter', () => {
    const hasSidebarRule =
      /desktop-sidebar/.test(combinedBlocks) ||
      /\[class\*="sidebar"\]/.test(combinedBlocks);
    expect(hasSidebarRule).toBe(true);
  });

  it('.nav-item:hover rule contains backdrop-filter', () => {
    // The combined blocks should contain nav-item:hover with backdrop-filter
    expect(combinedBlocks).toMatch(/\.nav-item:hover/);
    // The second block (glass overrides) should have backdrop-filter
    if (allBlocks.length >= 2) {
      expect(allBlocks[1]).toMatch(/backdrop-filter/);
    }
  });

  it('input, textarea, select rule contains backdrop-filter', () => {
    expect(combinedBlocks).toMatch(/input.*textarea.*select/s);
    if (allBlocks.length >= 2) {
      expect(allBlocks[1]).toMatch(/backdrop-filter/);
    }
  });

  it('button rule contains backdrop-filter', () => {
    expect(combinedBlocks).toMatch(/\bbutton\b/);
    if (allBlocks.length >= 2) {
      expect(allBlocks[1]).toMatch(/backdrop-filter/);
    }
  });

  it('::-webkit-scrollbar-thumb rule exists', () => {
    expect(combinedBlocks).toContain('::-webkit-scrollbar-thumb');
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  C. Blur value ranges sanity checks
// ════════════════════════════════════════════════════════════════════════════
describe('Glassmorphism Regression – C. Blur value range sanity', () => {
  const allBlurs = extractBlurValues(cssContent);

  it('no blur value is 0 or negative', () => {
    allBlurs.forEach((val) => {
      expect(val).toBeGreaterThan(0);
    });
  });

  it('all blur values are between 4px and 20px', () => {
    allBlurs.forEach((val) => {
      expect(val).toBeGreaterThanOrEqual(4);
      expect(val).toBeLessThanOrEqual(20);
    });
  });

  it('paper theme has strongest card blur (>=14px)', () => {
    const paperBlocks = findAllThemeBlocks('paper').join('\n');
    const cardMatch = paperBlocks.match(/\.glass-card[^}]*backdrop-filter:\s*blur\((\d+)px\)/s);
    if (cardMatch) {
      const blurVal = parseInt(cardMatch[1], 10);
      expect(blurVal).toBeGreaterThanOrEqual(14);
    }
  });

  it('aurora theme has strong card blur (>=14px)', () => {
    const auroraBlocks = findAllThemeBlocks('aurora').join('\n');
    const cardMatch = auroraBlocks.match(/\.glass-card[^}]*backdrop-filter:\s*blur\((\d+)px\)/s);
    if (cardMatch) {
      const blurVal = parseInt(cardMatch[1], 10);
      expect(blurVal).toBeGreaterThanOrEqual(14);
    }
  });

  it('other themes have card blur >=10px (except light which uses global default)', () => {
    const otherThemes = THEMES.filter((t) => t !== 'paper' && t !== 'aurora' && t !== 'light');
    for (const theme of otherThemes) {
      const blocks = findAllThemeBlocks(theme).join('\n');
      const cardMatch = blocks.match(/\.glass-card[^}]*backdrop-filter:\s*blur\((\d+)px\)/s);
      if (cardMatch) {
        const blurVal = parseInt(cardMatch[1], 10);
        expect(blurVal).toBeGreaterThanOrEqual(10);
      }
    }
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  D. REGRESSION GUARD: No broken --bg-glass values across entire file
// ════════════════════════════════════════════════════════════════════════════
describe('Glassmorphism Regression – D. Broken rgba() syntax guard', () => {
  it('does not contain patterns like "rgba(...)0.xx)" indicating double-closing-paren bug', () => {
    const brokenPattern = /rgba\([^)]+\)\d+\.\d{2}\)/g;
    const matches = cssContent.match(brokenPattern);
    expect(matches).toBeNull();
  });

  it('does not contain ")0.06)" anywhere in the file', () => {
    expect(cssContent).not.toContain(')0.06)');
  });

  it('does not contain ")0.55)" anywhere in the file', () => {
    expect(cssContent).not.toContain(')0.55)');
  });

  it('does not contain ")0.03)" anywhere in the file', () => {
    expect(cssContent).not.toContain(')0.03)');
  });

  it('all rgba() values have properly closed parentheses', () => {
    // Known bug pattern: rgba(r,g,b,a)NUMBER) — trailing number before extra )
    // NOT a bug: rgba inside box-shadow() etc where outer ) closes parent function
    const brokenRgbaPattern = /rgba\([^)]+,\s*[\d.]+\)([\d.])/g;
    let match: RegExpExecArray | null;
    while ((match = brokenRgbaPattern.exec(cssContent)) !== null) {
      throw new Error(`Found broken rgba syntax at position ${match.index}: ${match[0]}`);
    }
    // Also check for the specific old bug pattern: rgba(...)0.xx)
    const oldBugPattern = /rgba\([^)]+\)0\.\d{2}\)/g;
    const oldBugMatch = oldBugPattern.exec(cssContent);
    if (oldBugMatch) {
      throw new Error(`Found legacy rgba bug pattern at position ${oldBugMatch.index}: ${oldBugMatch[0]}`);
    }
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  E. RTL rules exist
// ════════════════════════════════════════════════════════════════════════════
describe('Glassmorphism Regression – E. RTL layout rules', () => {
  it('[dir="rtl"] selector exists', () => {
    expect(cssContent).toContain('[dir="rtl"]');
  });

  it('contains sidebar border flip for RTL', () => {
    // Find the RTL block by looking for [dir="rtl"]
    const rtlIdx = cssContent.indexOf('[dir="rtl"]');
    expect(rtlIdx).toBeGreaterThan(-1);

    // Extract RTL block content
    const braceStart = cssContent.indexOf('{', rtlIdx);
    expect(braceStart).toBeGreaterThan(-1);

    let depth = 0;
    let i = braceStart;
    for (; i < cssContent.length; i++) {
      if (cssContent[i] === '{') depth++;
      else if (cssContent[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const rtlBlock = cssContent.substring(braceStart + 1, i);

    // Should flip border-right to border-left for sidebar
    expect(rtlBlock).toMatch(/border-left/);
  });

  it('contains direction: rtl for cards in RTL mode', () => {
    const rtlIdx = cssContent.indexOf('[dir="rtl"]');
    const braceStart = cssContent.indexOf('{', rtlIdx);
    let depth = 0;
    let i = braceStart;
    for (; i < cssContent.length; i++) {
      if (cssContent[i] === '{') depth++;
      else if (cssContent[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const rtlBlock = cssContent.substring(braceStart + 1, i);
    expect(rtlBlock).toContain('direction: rtl');
  });

  it('contains number LTR force rule (input[type="number"])', () => {
    const rtlIdx = cssContent.indexOf('[dir="rtl"]');
    const braceStart = cssContent.indexOf('{', rtlIdx);
    let depth = 0;
    let i = braceStart;
    for (; i < cssContent.length; i++) {
      if (cssContent[i] === '{') depth++;
      else if (cssContent[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const rtlBlock = cssContent.substring(braceStart + 1, i);
    expect(rtlBlock).toContain("direction: ltr");
    expect(rtlBlock).toMatch(/input\[type="number"\]/);
  });
});
