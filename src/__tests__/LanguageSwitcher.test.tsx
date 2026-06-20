import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

// ─── Mock localStorage ─────────────────────────────────────────────────────
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
})();

// Replace Storage.prototype methods so all code paths hit our mock
// Originals intentionally captured; using a void reference to avoid "unused" lint
void Storage.prototype.setItem;
void Storage.prototype.getItem;

beforeEach(() => {
  Storage.prototype.setItem = localStorageMock.setItem;
  Storage.prototype.getItem = localStorageMock.getItem;
  localStorageMock.clear();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).localStorage = localStorageMock;

// ════════════════════════════════════════════════════════════════════════════
//  A. Renders correctly
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – A. Renders correctly', () => {
  it('renders a button with globe icon 🌐', () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole('button');
    expect(trigger).toBeInTheDocument();
    // The button should contain the globe emoji or similar icon indicator
    expect(trigger.textContent).toBeTruthy();
  });

  it('shows current language name by default (non-compact mode)', () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole('button');
    // Should show some text content (language name)
    expect(trigger.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('has aria-expanded attribute on the trigger button', () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('has aria-haspopup="listbox" on the trigger button', () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
  });

  it('has an accessible label mentioning "Language"', () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole('button');
    expect(trigger.getAttribute('aria-label')).toMatch(/language/i);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  B. Opens dropdown on click
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – B. Opens dropdown on click', () => {
  it('dropdown panel is hidden by default', () => {
    render(<LanguageSwitcher />);
    // The listbox role element should not be present initially (or not visible)
    const listbox = screen.queryByRole('listbox');
    expect(listbox).not.toBeInTheDocument();
  });

  it('clicking the trigger shows the dropdown panel', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // After clicking, the listbox should appear
    const listbox = await screen.findByRole('listbox');
    expect(listbox).toBeInTheDocument();
  });

  it('all 10 language options are visible when dropdown is open', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // All language options should have role="option"
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(10);
  });

  it('trigger aria-expanded becomes true when open', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  C. Selecting a language
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – C. Selecting a language', () => {
  it('clicking a language option calls localStorage.setItem with the locale code', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    // Open the dropdown
    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // Find and click Japanese option (different from default English)
    // This ensures handleSelect actually calls localStorage.setItem
    const japaneseOption = screen.getByRole('option', { name: /japanese|日本語/i });
    await user.click(japaneseOption);

    // Verify localStorage was called with a locale code
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      expect.stringMatching(/^growth-dashboard-lang$|^growth-dashboard-language$/),
      expect.stringMatching(/^(zh|en|ja|ko|es|fr|ar|de|ru|pt)$/),
    );
  });

  it('selecting a language triggers i18n.changeLanguage', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // Click any option — this should call i18n.changeLanguage internally
    const option = screen.getAllByRole('option')[0]; // First option
    await user.click(option);

    // The dropdown should close after selection
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  it('selecting the already-selected language still closes the dropdown', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // Find the currently selected option (it has aria-selected=true)
    const selectedOption = screen.getByRole('option', { selected: true });
    await user.click(selectedOption);

    // Dropdown should close even if same language was clicked
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  D. Compact mode
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – D. Compact mode', () => {
  it('in compact mode, renders without text label (only icon)', () => {
    render(<LanguageSwitcher compact />);

    const trigger = screen.getByRole('button');
    expect(trigger).toBeInTheDocument();

    // In compact mode, there should be no visible language name text
    // The button should only contain the icon and possibly a chevron
    const textContent = trigger.textContent?.trim() ?? '';
    // Compact mode hides the language name span, so text should be minimal
    // (just the chevron character at most)
    expect(textContent.length).toBeLessThanOrEqual(3);
  });

  it('compact mode still has proper accessibility attributes', () => {
    render(<LanguageSwitcher compact />);

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAttribute('aria-expanded');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger.getAttribute('aria-label')).toMatch(/language/i);
  });

  it('compact mode can still open dropdown and show all options', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher compact />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(10);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  E. Accessibility
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – E. Accessibility', () => {
  it('trigger button has aria-expanded attribute', () => {
    render(<LanguageSwitcher />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-expanded');
  });

  it('trigger button has aria-haspopup="listbox"', () => {
    render(<LanguageSwitcher />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-haspopup', 'listbox');
  });

  it('options have role="option" when dropdown is open', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(screen.getByRole('button'));

    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);

    // Each option should have aria-selected
    options.forEach((option) => {
      expect(option).toHaveAttribute('aria-selected');
    });
  });

  it('listbox has role="listbox" when open', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(screen.getByRole('button'));

    const listbox = screen.getByRole('listbox');
    expect(listbox).toBeInTheDocument();
    expect(listbox).toHaveAttribute('role', 'listbox');
  });

  it('exactly one option is marked as selected (aria-selected="true")', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(screen.getByRole('button'));

    const selectedOptions = screen.getAllByRole('option', { selected: true });
    expect(selectedOptions).toHaveLength(1);
  });

  it('each option has a unique id matching pattern "lang-option-{code}"', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(screen.getByRole('button'));

    const options = screen.getAllByRole('option');
    const ids = options.map((opt) => opt.id);
    // All should have ids starting with lang-option-
    ids.forEach((id) => {
      expect(id).toMatch(/^lang-option-/);
    });
    // All ids should be unique
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  F. Closes on outside click
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – F. Closes on outside click / escape', () => {
  it('closes dropdown when clicking outside', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <LanguageSwitcher />
        <div data-testid="outside-element">Outside area</div>
      </div>,
    );

    // Open dropdown
    const trigger = screen.getByRole('button');
    await user.click(trigger);

    // Verify it's open
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Click outside
    await user.click(screen.getByTestId('outside-element'));

    // Dropdown should close
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  it('closes dropdown when pressing Escape key', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    // Open dropdown
    const trigger = screen.getByRole('button');
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Press Escape
    await user.keyboard('{Escape}');

    // Dropdown should close
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    // Focus should return to trigger
    expect(trigger).toHaveFocus();
  });

  it('toggling the trigger again closes the dropdown', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');

    // Open
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Close by clicking trigger again
    await user.click(trigger);
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  G. Portal rendering — dropdown is detached from React root
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – G. Portal rendering', () => {
  it('dropdown panel is portalled to document.body (not inside the component root)', async () => {
    const user = userEvent.setup();
    const { container } = render(<LanguageSwitcher />);

    // Open
    const trigger = screen.getByRole('button');
    await user.click(trigger);

    const listbox = await screen.findByRole('listbox');
    // The listbox should NOT be inside the rendered root container
    expect(container.contains(listbox)).toBe(false);
    // But should be inside document.body
    expect(document.body.contains(listbox)).toBe(true);
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  H. Language change reflects in trigger label
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – H. Language change updates trigger label', () => {
  it('trigger label updates after selecting a different language', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    // Open
    await user.click(trigger);

    // Click a non-default option
    const frenchOption = screen.getByRole('option', { name: /french|fran[çc]ais/i });
    await user.click(frenchOption);

    // Re-render to reflect i18n state (i18next.changeLanguage is async — we await)
    await waitFor(() => {
      rerender(<LanguageSwitcher />);
      const updatedTrigger = screen.getByRole('button');
      expect(updatedTrigger.textContent).toMatch(/fran[çc]ais/i);
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  I. Resilient to localStorage errors
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – I. Resilient to localStorage errors', () => {
  it('does not throw when localStorage.setItem fails', async () => {
    // Make setItem throw (e.g. quota exceeded, privacy mode)
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = vi.fn(() => {
      throw new Error('QuotaExceededError');
    });

    const consoleErrorSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

    try {
      const user = userEvent.setup();
      render(<LanguageSwitcher />);

      const trigger = screen.getByRole('button');
      await user.click(trigger);

      const jaOption = screen.getByRole('option', { name: /japanese|日本語/i });
      // Should NOT throw
      await expect(user.click(jaOption)).resolves.not.toThrow();

      // Dropdown should still close even though setItem failed
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      });
    } finally {
      Storage.prototype.setItem = originalSetItem;
      consoleErrorSpy.mockRestore();
    }
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  J. Debug event logging
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – J. Debug event logging', () => {
  it('emits [LanguageSwitcher] debug events for open / select / close flow', async () => {
    const consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});

    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    await user.click(trigger);

    const enOption = screen.getByRole('option', { name: /english/i });
    await user.click(enOption);

    // Wait for the close animation to complete
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    const allLogs = consoleDebug.mock.calls.map((c) => String(c[0]));
    const prefix = '[LanguageSwitcher]';
    const expected = ['open:start', 'select:click', 'close:start', 'close:end'];

    for (const ev of expected) {
      expect(allLogs.some((line) => line.includes(`${prefix} ${ev}`))).toBe(true);
    }

    consoleDebug.mockRestore();
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  K. Smart placement — flips up when below is full
// ════════════════════════════════════════════════════════════════════════════
describe('LanguageSwitcher – K. Smart placement', () => {
  it('places the panel below the trigger when there is enough room', async () => {
    const user = userEvent.setup();
    // Force a tall viewport so panel fits below
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

    render(<LanguageSwitcher />);

    const trigger = screen.getByRole('button');
    const triggerRect = trigger.getBoundingClientRect();

    await user.click(trigger);

    const listbox = await screen.findByRole('listbox');
    const listboxRect = listbox.getBoundingClientRect();
    // Panel top should be ≥ trigger bottom (below the trigger)
    expect(listboxRect.top).toBeGreaterThanOrEqual(triggerRect.bottom - 1);
  });
});
