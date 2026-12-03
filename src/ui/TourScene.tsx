/** Small moving pictures for the duck's tips: the camera (a sheet straightening), editing a page, moving pages, signing. */
export const SCENES = ['camera', 'edit', 'pages', 'sign'] as const;

export function Scene({ kind }: { kind: (typeof SCENES)[number] }) {
  return (
    <svg className={`tour-scene tour-scene-${kind}`} viewBox="0 0 160 96" aria-hidden="true">
      {kind === 'camera' && (
        <>
          <rect className="ts-phone" x="52" y="4" width="56" height="88" rx="9" />
          <rect className="ts-screen" x="57" y="12" width="46" height="66" rx="3" />
          <g className="ts-sheet">
            <rect x="63" y="20" width="34" height="46" rx="2" />
            <line x1="68" y1="30" x2="92" y2="30" />
            <line x1="68" y1="37" x2="88" y2="37" />
            <line x1="68" y1="44" x2="91" y2="44" />
          </g>
          <path className="ts-corners" d="M60 24v-6h6 M100 24v-6h-6 M60 62v6h6 M100 62v6h-6" />
          <circle className="ts-shutter" cx="80" cy="85" r="4" />
          <rect className="ts-flash" x="57" y="12" width="46" height="66" rx="3" />
        </>
      )}
      {kind === 'edit' && (
        <>
          <rect className="ts-page" x="44" y="6" width="72" height="84" rx="4" />
          <line className="ts-line" x1="54" y1="22" x2="104" y2="22" />
          <rect className="ts-cover" x="54" y="34" width="40" height="8" rx="1" />
          <line className="ts-line" x1="54" y1="52" x2="98" y2="52" />
          <rect className="ts-hl" x="52" y="48" width="48" height="8" rx="2" />
          <path className="ts-tick" d="M56 70 l6 7 l13 -15" />
          <text className="ts-text" x="82" y="76">
            Aa
          </text>
        </>
      )}
      {kind === 'pages' && (
        <>
          <rect className="ts-mini" x="30" y="10" width="26" height="34" rx="3" />
          <rect className="ts-mini ts-slot" x="67" y="10" width="26" height="34" rx="3" />
          <rect className="ts-mini" x="104" y="10" width="26" height="34" rx="3" />
          <g className="ts-moving">
            <rect className="ts-mini ts-lift" x="104" y="10" width="26" height="34" rx="3" />
            <circle className="ts-finger" cx="121" cy="34" r="6" />
          </g>
          <rect className="ts-capsule" x="38" y="60" width="84" height="22" rx="11" />
          <circle className="ts-dot" cx="58" cy="71" r="3.5" />
          <circle className="ts-dot" cx="80" cy="71" r="3.5" />
          <circle className="ts-dot" cx="102" cy="71" r="3.5" />
        </>
      )}
      {kind === 'sign' && (
        <>
          <rect className="ts-page" x="44" y="6" width="72" height="84" rx="4" />
          <line className="ts-line" x1="54" y1="20" x2="104" y2="20" />
          <line className="ts-line" x1="54" y1="28" x2="96" y2="28" />
          <line className="ts-line" x1="54" y1="36" x2="100" y2="36" />
          <line className="ts-base" x1="58" y1="74" x2="104" y2="74" />
          <path className="ts-sig" d="M60 70 c4 -14 8 -14 7 -2 c-1 8 5 -12 9 -8 c3 3 -2 9 2 8 c4 -1 6 -10 10 -6 c2 2 0 6 4 5 l8 -3" />
        </>
      )}
    </svg>
  );
}
