import { describe, expect, it } from 'vitest';
import { socialImagePrompt, socialPostSummary } from './socialImagePrompt';

describe('social image context', () => {
  it('includes substantive body details beyond the title and a long opening hook', () => {
    const text = 'Documentation gets complicated when teams grow and the same old habits repeat. '.repeat(8) + 'Every page should name an owner and link to the pull request that last changed its behavior. The release checklist must block deployment when the public API example fails.';
    const prompt = socialImagePrompt({ headline: 'Keep docs current', texts: [text] });
    expect(prompt).toContain('release checklist must block deployment');
    expect(prompt).toContain('Post summary'); expect(prompt).toContain('Keep docs current');
  });
  it('uses the richest current caption consistently rather than the selected platform teaser', () => {
    const short = 'Make docs useful.';
    const rich = 'Give every API endpoint a runnable example. Run the example in CI against the release candidate. Ask the owning engineer to approve any behavior change.';
    expect(socialPostSummary({ headline: 'API docs', texts: [short, rich] })).toEqual(socialPostSummary({ headline: 'API docs', texts: [rich, short] }));
    expect(socialPostSummary({ headline: 'API docs', texts: [short, rich] })).toContain('owning engineer');
  });
  it('same title and different current content produce different prompts without invented facts', () => {
    const a = socialImagePrompt({ headline: 'Better support', texts: ['Use a shared inbox to assign each question to one owner. Save the resolved answer in the help center.'] });
    const b = socialImagePrompt({ headline: 'Better support', texts: ['Show a live service status page before customers open a ticket. Add an incident timeline with timestamps.'] });
    expect(a).not.toEqual(b); expect(a).toContain('shared inbox'); expect(b).toContain('incident timeline'); expect(a).not.toContain('incident timeline');
  });
  it('retains creative direction verbatim while appending authoritative current context', () => {
    const direction = 'A folded paper map with a single olive route, photographed from above.';
    const p = socialImagePrompt({ headline: 'Documentation ownership', texts: ['Route every documentation change to the engineer who owns that API. Keep the review linked to its pull request.'], direction });
    expect(p.startsWith(direction + '\n\n')).toBe(true); expect(p).toContain('engineer who owns that API');
  });
  it('preserves decimal quantities, version identifiers and code property names verbatim', () => {
    const text = 'Export schema v1.2 without losing nested fields. Validation catches values below 12.5 percent before publishing. Keep api.response.status in the shared contract.';
    const summary = socialPostSummary({ headline: 'Data contracts', texts: [text] });
    expect(summary).toContain('schema v1.2'); expect(summary).toContain('12.5 percent'); expect(summary).toContain('api.response.status');
  });
  it('keeps a rich visible default editable with balanced context and room for a short direction', () => {
    const opening = 'Begin by assigning an API owner and connect the documentation review to the pull request that changes behavior.';
    const middle = 'Keep schema v1.2 as the compatibility contract, ' + 'including every documented field and its supported validation rules, '.repeat(5) + 'and preserve the original nested fields.';
    const ending = 'Before publishing, validate values below 12.5 percent and block the deployment when the runnable example fails.';
    const context = { headline: 'Keep the API contract synchronized with the developer documentation and every supported SDK across all production releases and compatibility versions', texts: [opening + ' ' + middle + ' The reviewer checks the runnable examples against the release candidate and confirms that every documented response field remains compatible with the published contract before approving the change. ' + ending] };
    const full = socialImagePrompt(context), visible = socialImagePrompt(context, { maxLength: 900 });
    expect(full.length).toBeGreaterThan(900); expect(visible.length).toBeLessThanOrEqual(900);
    expect(visible).toContain('API owner'); expect(visible).toContain('schema v1.2'); expect(visible).toContain('12.5 percent'); expect(visible).toContain('runnable example fails');
    const edited = visible + ' Use blue lighting.';
    expect(edited.length).toBeLessThanOrEqual(1000);
    expect(socialImagePrompt({ ...context, direction: edited })).toContain('Use blue lighting.');
    expect(socialImagePrompt(context)).toBe(full); // UI budgeting never shortens the authoritative backend context.
  });
  it('does not trim an explicitly saved creative direction when limiting a visible default', () => {
    const direction = 'Preserve this exact creative direction. '.repeat(30);
    expect(socialImagePrompt({ headline: 'A useful topic', texts: ['A current post about a runnable API example.'], direction }, { maxLength: 900 }).startsWith(direction.trim())).toBe(true);
  });
  it('removes URLs and hashtag noise and bounds extracted context', () => {
    const summary = socialPostSummary({ headline: 'Testing', texts: ['A useful sentence about contract tests and API examples. '.repeat(150) + 'Keep a rollback plan. https://tracking.test/path #docs #growth'] });
    expect(summary.length).toBeLessThanOrEqual(850); expect(summary).not.toContain('https://'); expect(summary).not.toContain('#growth');
  });
});
