import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RegenerationMenu, regenerationMenuPosition } from './RegenerationMenu';

describe('compact generation menu at rest', () => {
  it.each([false, true])('renders one explicit action, with no scope buttons or request on render (generate=%s)', generate => {
    const choose = vi.fn();
    const html = renderToStaticMarkup(React.createElement(RegenerationMenu, { label: generate ? 'Generate image' : 'Regenerate text', context: 'business:pack:x', targets: ['linkedin', 'x'], generate, onChoose: choose }));
    expect(html.match(/<button\b/g)).toHaveLength(1);
    expect(html).toContain('aria-haspopup="menu"'); expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('All platforms'); expect(html).not.toContain('role="menu"');
    expect(choose).not.toHaveBeenCalled();
  });
  it('disables the trigger when no editable platform exists or the pack is busy', () => {
    for (const props of [{ targets: [] }, { targets: ['x'], loading: true }, { targets: ['x'], disabled: true }]) {
      const html = renderToStaticMarkup(React.createElement(RegenerationMenu, { label: 'Regenerate text', context: 'pack', onChoose: vi.fn(), ...props } as React.ComponentProps<typeof RegenerationMenu>));
      expect(html).toContain('disabled=""'); expect(html).toContain('aria-expanded="false"');
    }
  });
});

describe('generation menu viewport placement', () => {
  it('opens beneath a desktop trigger when the full menu fits', () => {
    const anchor = { left: 900, right: 1020, top: 200, bottom: 234 };
    const result = regenerationMenuPosition(anchor, { width: 1440, height: 900 }, 3);
    expect(result.top).toBeGreaterThan(anchor.bottom); expect(result.left + result.width).toBe(anchor.right);
  });
  it('flips a bottom-of-screen trigger above its anchor without clipping', () => {
    const anchor = { left: 200, right: 370, top: 690, bottom: 734 };
    const result = regenerationMenuPosition(anchor, { width: 390, height: 760 }, 4);
    expect(result.top + result.height).toBeLessThan(anchor.top);
    expect(result.left).toBeGreaterThanOrEqual(12); expect(result.left + result.width).toBeLessThanOrEqual(378);
  });
  it.each([320, 390, 768])('keeps all nine scopes inside a short %spx viewport', width => {
    const result = regenerationMenuPosition({ left: 5, right: 180, top: 110, bottom: 150 }, { width, height: 240 }, 9);
    expect(result.left).toBeGreaterThanOrEqual(12); expect(result.top).toBeGreaterThanOrEqual(12);
    expect(result.left + result.width).toBeLessThanOrEqual(width - 12);
    expect(result.top + result.height).toBeLessThanOrEqual(228);
    expect(result.height).toBeLessThan(9 * 44);
  });
});
