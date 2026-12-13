import type { BlogSlug } from '@/lib/marketing-posts';
import { BrandIcon } from '@/components/brand';

// A small series of landscape prints. The same illustration is used as a guide's
// cover and as its thumbnail. Each slug occurs only once on any given page.
const palettes = {
  'does-chatgpt-recommend-you': ['#ffac74', '#fff1d2', '#ed6018', '#822e1d'],
  'rank-a-new-website': ['#74bfc3', '#fff3ce', '#257980', '#143b42'],
  'reddit-without-getting-banned': ['#483448', '#f1a48b', '#88374b', '#331e32'],
  'page-two-refresh': ['#83b2e2', '#fff1dd', '#4469a6', '#192f59'],
  'safe-backlinks-new-sites': ['#ffc773', '#fff6d0', '#b06c31', '#4e322c'],
} satisfies Record<BlogSlug, string[]>;

function Balloon() {
  return <>
    <path d="M-13 92l7 24H6l7-24M0 95v19" stroke="#783322" fill="none" strokeWidth="1.6" />
    <path d="M-9 110H9l-2 12H-7Z" fill="#64231a" />
    <path d="M-9 110H9v3H-9Z" fill="#db4d17" />
    <path fill="#ae3419" d="M-13 98C-23 74-78 37-78-5a78 69 0 0 1 156 0c0 42-55 79-65 103Z"/>
    <path fill="#ff6e19" d="M-12 96C-23 70-64 37-64-7c0-89 128-89 128 0 0 44-41 77-52 103Z"/>
    <path fill="#ffe0a8" d="M-9 96C-19 63-50 32-50-10c0-86 100-86 100 0 0 42-31 73-41 106Z"/>
    <path fill="#fff6d9" d="M-4 96C-10 62-32 30-32-13c0-80 64-80 64 0 0 43-22 75-28 109Z"/>
    <g transform="translate(-29 -28)"><BrandIcon k="ChatGPT" s={58} style={{ color: '#622418' }} /></g>
    <path d="M-61 30C-42 60-21 72-12 96H12C22 70 48 55 65 30C39 57-32 61-61 30" fill="#8e301f" opacity=".18" />
    <path fill="#cc4013" d="M-18 87Q0 91 18 87l-6 12h-24z"/>
  </>;
}

function Subject({ slug }: { slug: BlogSlug }) {
  switch (slug) {
    case 'does-chatgpt-recommend-you':
      return <>
        <g transform="translate(128 152) scale(.26)" opacity=".62"><Balloon /></g>
        <g transform="translate(341 118)"><Balloon /></g>
      </>;
    case 'rank-a-new-website':
      return <>
        <path d="M302 164V53" stroke="#293b36" strokeWidth="4" />
        <path d="M304 54C356 39 366 80 421 61C379 107 359 76 304 95Z" fill="#f75816" />
        <path d="M52 358L299 135 591 368H52Z" fill="#387981" />
        <path d="M299 135l-30 56 8 15-38 47 8 23-67 37h-80Z" fill="#84aeab" />
        <path d="M209 215l90-80 108 88-56-27 14 23-48-37-21 26-3-38-40 40 13-26Z" fill="#fffae8" />
        <path d="M299 135l-6 35-40 40 13-26-57 31Z" fill="#d8ebde" />
      </>;
    case 'reddit-without-getting-banned':
      return <>
        <path d="M251 55Q345 13 410 77q27 27 7 60c-19 29-41 35-78 38l-44 27 2-31c-68-13-90-76-46-116Z" fill="#fff2d7" />
        <g transform="translate(272 42)"><BrandIcon k="reddit" s={108} /></g>
        <path d="M-10 92h5l4-10 4 10h8l-7 6 3 10-8-6-8 6 3-10Z" transform="translate(120 -17)" fill="#ffe4cd"/>
        {[61, 170, 480, 558].map((x, i) => <path key={x} d={`M${x} ${i % 2 ? 137 : 41}v12m-6-6h12`} stroke="#ffe4cd" strokeWidth="2"/>)}
      </>;
    case 'page-two-refresh':
      return <>
        <path d="M-9 184C135 275 319 127 188 114C107 106 136 288 343 164" stroke="#fefcf2" fill="none" strokeWidth="3" strokeDasharray="7 8" />
        <path d="M247 123L477 51 382 215l-42-51-30 16-9-38Z" fill="#fffced" />
        <path d="M301 142L477 51 340 164l-30 16Z" fill="#ce4214" />
        <path d="M301 142L477 51 310 180Z" fill="#ff7737" />
        <path d="M340 164L477 51 382 215Z" fill="#fce9cf" />
      </>;
    case 'safe-backlinks-new-sites':
      return <>
        <path d="M0 229l640-26" stroke="#55332a" strokeWidth="11"/>
        <path d="M0 187Q84 170 160 103Q344 284 528 89Q599 145 640 139" stroke="#623526" strokeWidth="5" fill="none" />
        {[160, 529].map((x, i) => <path key={x} d={`M${x} ${i ? 77 : 88}l-8 240h25l-9-240Z`} fill="#663826" />)}
        {Array.from({ length: 17 }, (_, i) => {
          // Follow the quadratic cable between the towers.
          const t = (i + 1) / 18;
          const x = 160 + 368 * t;
          const y = 103 * (1 - t) ** 2 + 2 * 284 * t * (1 - t) + 89 * t ** 2;
          return <path key={i} d={`M${x} ${y}V${229 - 26 * x / 640}`} stroke="#794232" strokeWidth="2" />;
        })}
      </>;
  }
}

export function GuideCover({ slug }: { slug: BlogSlug }) {
  const [sky, light, hills, ink] = palettes[slug];
  const bridge = slug === 'safe-backlinks-new-sites';
  const dusk = slug === 'reddit-without-getting-banned';
  return <div className="guide-cover" aria-hidden="true">
    <svg viewBox="0 0 640 368" fill={hills} focusable="false">
      <defs>
        <linearGradient id={slug+'-sky'} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".68" stopColor={light} />
        </linearGradient>
        <path id={slug+'-tree'} d="M0 0L-11 34h4L-17 59h6L-24 88h19v18H5V88h19L11 59h6L7 34h4Z" />
      </defs>
      <rect width="640" height="368" fill={`url(#${slug}-sky)`} />
      <circle cx={bridge ? 334 : 486} cy={bridge ? 155 : 120} r={dusk ? 29 : 66} fill="#fff9dd" />
      <g fill="#fff9e8" opacity=".54">
        <path d="M-5 92Q30 90 55 96Q96 45 130 106Q166 85 201 117H-5Z"/>
        <path d="M417 149Q445 137 471 143Q504 121 544 138Q576 87 645 118V153Z"/>
      </g>
      {!dusk && <path d="M59 63q11-3 17 6 4-11 18-12m33-32q8-2 12 4 4-8 12-9m5 36q9-4 16 5 3-10 15-11" fill="none" stroke={ink} strokeWidth="2.5" strokeLinecap="round" opacity=".75" transform={bridge ? 'translate(130 3)' : 'translate(23 15)'}/>}
      <path d="M0 211l106-41 36 13 29-5 127 53 153-57 32 4 75-19 29 6 53-21v224H0Z" opacity=".18" />
      <path d="M0 183l46 12 68 36 18-2 171 54 99-47 45-7 70-25 41 5 82-13v172H0Z" opacity=".34" />
      {!bridge && <path d="M0 263q154-106 295-33t345 20v118H0Z" opacity=".42" />}
      <Subject slug={slug} />
      <path d="M0 215c105 0 104 37 187 52s170 104 353 101H0Z" />
      <path d="M640 210c-111 24-141 64-204 70S268 337 189 368h451Z" fill={ink} opacity=".65" />
      <path d="M0 239c154 62 179 106 311 129H0ZM640 261c-114 20-173 68-303 107h303Z" fill={ink} />
      <g fill={ink}>
        {[0, 42, 73, 96, 130, 150, 169, 210, 458, 521, 548, 560, 590, 612, 639].map((x, i) => {
          const depth = Math.min(x, 640 - x);
          const scale = .46 + (i * 7 % 11) / 14;
          return <use key={x} href={'#'+slug+'-tree'} transform={`translate(${x} ${(x < 300 ? 244 : 263) + depth * .44 - 96 * scale}) scale(${scale})`}/>;
        })}
      </g>
    </svg>
  </div>;
}
