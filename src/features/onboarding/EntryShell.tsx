import Image from 'next/image';
import '../marketing/public-fonts.css';
import s from './EntryShell.module.css';

/** Public account entry. Signed-in billing and recovery continue using the app theme. */
export function EntryShell({ children }: { children: React.ReactNode }) {
  return <div className={s.entry}>
    <header className={s.wordmark}>
      <a href="/" aria-label="Radar home">
        <Image src="/brand/radar-mark.svg" alt="" width={30} height={30} priority />Radar
      </a>
    </header>
    <div className={s.art} aria-hidden="true">
      <div className={s.scope}>
        <svg viewBox="-250 -250 500 500" fill="none" stroke="currentColor">
          {[70, 116, 162, 208, 248].map((r, i) => <circle key={r} r={r} opacity={.34 - i*.053} />)}
          <circle r="185" strokeDasharray="1.4 7.5" strokeWidth="6" opacity=".25" />
          <path d="M0 -248V248M-248 0H248M-175-175 175 175M175-175 -175 175" strokeDasharray="2 6" opacity=".25" />
          {[[35,-111],[-143,-76],[-66,-23],[131,95],[-100,59],[67,-20],[173,-115]].map(([x,y]) =>
            <g key={x} fill="currentColor" stroke="none">
              <circle cx={x} cy={y} r="10" opacity=".13" />
              <circle cx={x} cy={y} r="5" stroke="white" strokeWidth="1.5" />
            </g>)}
        </svg>
        <span />
      </div>
      <p>Be found where<br /><em>people search.</em></p>
    </div>
    <main className={s.form}>{children}</main>
  </div>;
}
