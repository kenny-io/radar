import { describe, expect, it } from 'vitest';
import { autopilotHandoffEmail } from './legacyContent';

const action = (key: string) => ({ key, href: 'https://private.example', title: 'Private thread', text: 'Sensitive draft' });
const base = { appUrl: 'https://radar.example', businessName: 'Fieldnote', dashboardUrl: 'https://radar.example/dashboard?activity=1', manageUrl: 'https://radar.example/settings' };
const fridays = ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'];

describe('Friday Autopilot summaries', () => {
  it.each(['brief:1', 'pack:2', 'social:x', 'failed-post:3', 'blog', 'blog-paused', 'pr-open:4', 'failed-article:5', 'stage:6'])('varies the subject and opening across four Fridays for %s', key => {
    const emails = fridays.map(day => autopilotHandoffEmail({ ...base, day, items: [action(key)] }));
    expect(new Set(emails.map(e => e.subject)).size).toBe(4);
    expect(new Set(emails.map(e => e.text.split('\n')[0])).size).toBe(4);
    for (const { subject, text } of emails) {
      expect(subject).toContain('Fieldnote');
      expect(text).toContain('1 action waiting');
      expect(text).toContain(base.dashboardUrl);
      expect(text).toContain(base.manageUrl);
      expect(text + subject).not.toMatch(/private|sensitive|%|undefined/i);
    }
  });
  it('rotates distinct pending topics while keeping retries stable and including real performance', () => {
    const items = [action('brief:1'), action('brief:2'), action('blog')];
    const performance = 'Google Search brought 128 clicks last week.';
    const render = (day: string) => autopilotHandoffEmail({ ...base, items, performance, day });
    const emails = fridays.map(render);
    expect(render(fridays[0])).toEqual(autopilotHandoffEmail({ ...base, items: [...items].reverse(), performance, day: fridays[0] }));
    expect(emails.filter(e => e.text.includes('Daily Brief'))).toHaveLength(2);
    expect(emails.filter(e => e.text.includes('blog'))).toHaveLength(2);
    for (const { text } of emails) {
      expect(text).toContain('3 actions waiting');
      expect(text).toContain(performance);
    }
  });
  it('does not compose an empty reminder', () => {
    expect(() => autopilotHandoffEmail({ ...base, day: fridays[0], items: [] })).toThrow();
  });
});
