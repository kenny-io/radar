import { fmtD } from '@/lib/format';

export function DayHeading({ today, first }: { today: string; first: string }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return <header className="dash-heading enter">
    <time dateTime={today}>{fmtD(today, { weekday: 'long', month: 'long', day: 'numeric' })}</time>
    <h1>{greeting}{first && <>, <em>{first}</em></>}</h1>
  </header>;
}
