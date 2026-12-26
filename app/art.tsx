// A shared ink line and flat spot colors keep the counter illustrations consistent.
const pen = { stroke: '#112f26', strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

export function NoodleBowl() {
  return <svg viewBox="0 -16 340 274" aria-hidden="true" {...pen} strokeWidth="4">
    <ellipse cx="174" cy="234" rx="107" ry="9" fill="#dc9b29" stroke="none"/>
    <path d="M50 78q0 17 16 19-16 1-16 20-2-18-16-20 14-2 16-19ZM293 135q1 13 13 15-12 1-13 15-2-14-13-15 12-2 13-15Z" fill="#fffef2" strokeWidth="3"/>
    <path d="M84 64q-11-10-11-21m21 14 1-18m176 55 12-14m-5 25 19-5M56 186l-17 6m27 7-11 13"/>
    <g transform="rotate(-6 171 163)">
      <path d="M134 213v12q37 14 78 0v-12" fill="#ff704f"/>
      <path d="M72 135q10 84 100 85t99-85" fill="#ff805e"/>
      <path d="M81 165q85 29 181 0" stroke="#ffb485" strokeWidth="8"/>
      <ellipse cx="171" cy="132" rx="103" ry="29" fill="#fffbee"/>
      <ellipse cx="171" cy="134" rx="92" ry="21" fill="#b94420" strokeWidth="3"/>
      <path d="M113 130q-21-4-24-22t17-8q-10-22 5-23t21 27q11-19 19-7t-7 34Z" fill="#71bd64"/>
      <path d="M111 93l12 33m-20-18 16 8" strokeWidth="3"/>
      <path d="M190 131q9-40 25-38t9 18q23-23 31-8t-16 29" fill="#66b35a"/>
      <g fill="#fff9de">
        <path d="M212 140c-11-31 17-52 36-34 12 12 5 30-9 36Z"/>
        <circle cx="232" cy="126" r="11" fill="#ffb823" strokeWidth="3"/>
      </g>
      <path d="M94 142q8-24 28-14 6-15 25-8 16-16 33-2 10-13 27 1 11-3 17 13 12-1 13 13-66 20-143-3Z" fill="#ffce4b" strokeWidth="3"/>
      <path d="M110 143q16-22 31 3m-20 1q6-9 12 0m36-17q11-17 28-1m-19 16q22-31 44-1m-32 2q9-13 20-2" strokeWidth="3"/>
      <g fill="#ffdd70" strokeWidth="3">
        <path d="M151 140c-26-23 23-48-3-80q-2-11 8-9c29 36-19 59 6 85Z"/>
        <path d="M165 138c-22-28 25-45-6-83l10-4c32 42-13 56 6 84Z"/>
        <path d="M180 129c-17-22 24-48-8-78l10-5c36 35-6 65 7 79Z"/>
      </g>
      <path d="M129 59 305 26l1 7-176 30ZM131 49 291 5l2 7-161 41Z" fill="#ef6641" strokeWidth="3"/>
      <path d="M95 170q9 19 24 25" stroke="#ffd9b2" strokeWidth="6"/>
      <path d="M142 181v5m60-5v5" strokeWidth="8"/>
      <path d="M160 187q12 19 24 0Z" fill="#112f26"/>
      <path d="M127 189h7m77 0h7" stroke="#ce3e34" strokeWidth="5"/>
    </g>
  </svg>;
}

export function Takeaway() {
  return <svg viewBox="0 0 190 150" {...pen} strokeWidth="3" aria-hidden="true">
    <ellipse cx="98" cy="136" rx="70" ry="5" fill="currentColor" opacity=".12" stroke="none"/>
    <g transform="rotate(6 95 80)">
      <path d="M65 54Q69-8 100 24q7 9 7 26" stroke="#43866d" strokeWidth="6"/>
      <path d="M54 44h91l9 79-22 12-89-5Z" fill="#ffc663"/>
      <path d="m54 44 76 5 2 86-89-5Z" fill="#ffe3a2"/>
      <path d="m130 49 15-5m-12 89 9-16 12 6m-12-6-3-60"/>
      <path d="M72 59q0-34 19-34t19 34" strokeWidth="6"/>
      <path d="M72 82v4m32-4v4" strokeWidth="6"/>
      <path d="M81 99q7-8 15 0"/>
      <path d="M60 90h6m44 0h6" stroke="#f48b63" strokeWidth="5"/>
    </g>
    <path d="M32 61 15 56m22-6-9-14m134 36 14-7m-13 19 11 2"/>
  </svg>;
}

export function Dish({ index }: { index: number }) {
  return <svg viewBox="0 0 72 72" {...pen} strokeWidth="2.6" aria-hidden="true">
    {[
      <g key="pepper">
        <path d="M8 57q20 2 25-24c7-27 39-6 18 15Q35 65 8 60Z" fill="#ff5d41"/>
        <path d="M33 30q1-12 14-10 3-13 14-12l1 5q-10-1-10 10 9 3 6 14l-9-7-4 5-3-7Z" fill="#69ad45"/>
        <path d="M43 39q-3 10-13 14" stroke="#ffbf89" strokeWidth="4"/>
      </g>,
      <g key="meal">
        <path d="m40 34 18-27m-9 27L65 14" strokeWidth="4"/>
        <path d="M10 38q-1-11 9-11 2-13 14-9 11-6 15 6 11-2 13 14Z" fill="#fffdf2"/>
        <path d="m22 30 2-3m9-3 3 2m4 5 2-2" stroke="#48916a"/>
        <path d="M9 37h54q-3 19-20 22v4H29v-4Q12 56 9 37Z" fill="#66bc91"/>
        <path d="M13 45h46" stroke="#fffae6" strokeWidth="4"/>
      </g>,
      <g key="fast">
        <path d="M26 9h30L40 30h20L18 65l11-26H11Z" fill="#ffbf26"/>
        <path d="M29 15h11M7 21h7M56 51h8M48 59h10" strokeWidth="3"/>
      </g>,
      <g key="ice">
        <path d="M21 35h31L36 66Z" fill="#ffc361"/>
        <path d="m29 42 11 10m4-10-12 11" strokeWidth="2"/>
        <path d="M20 30C15 10 52 3 53 30c12 8-1 16-8 10q-6 9-12 1c-7 7-10 0-10-3-12 4-13-6-3-8Z" fill="#ff95b6"/>
        <circle cx="38" cy="13" r="6" fill="#fa5747"/><path d="M39 8q1-5 8-5M24 27l4-4m10 7 4 2"/>
      </g>
    ][index]}
  </svg>;
}
