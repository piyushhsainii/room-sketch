// The same 336 × 262 footprint is projected onto a 2:1 drafting grid or viewed from above.
const ink = "#222931";

function Materials() {
  return (
    <defs>
      <linearGradient id="plaster" x2="1" y2=".3">
        <stop stopColor="#d0d0ca" /><stop offset=".33" stopColor="#eeeee9" /><stop offset="1" stopColor="#fafaf7" />
      </linearGradient>
      <linearGradient id="glass" x2="0" y2="1">
        <stop stopColor="#d4e1ec" /><stop offset=".66" stopColor="#fff" />
      </linearGradient>
      <linearGradient id="dusk" x2="0" y2="1">
        <stop stopColor="#071633" /><stop offset="1" stopColor="#45659b" />
      </linearGradient>
      <radialGradient id="lamplight">
        <stop stopColor="#fff7d4" stopOpacity=".96" />
        <stop offset=".26" stopColor="#ffdf96" stopOpacity=".56" />
        <stop offset="1" stopColor="#ffcb79" stopOpacity="0" />
      </radialGradient>
      <clipPath id="room-silhouette"><path d="M48 151 322 14 670 188V402L396 539 48 365Z" /></clipPath>
      <clipPath id="plan-interior"><rect width="336" height="262" /></clipPath>
      <linearGradient id="linen" x2=".15" y2="1">
        <stop stopColor="white" /><stop offset=".8" stopColor="#f2f0e9" /><stop offset="1" stopColor="#cecac2" />
      </linearGradient>
      <linearGradient id="ceramic">
        <stop stopColor="white" /><stop offset=".5" stopColor="#eeeae2" /><stop offset="1" stopColor="#aaa89f" />
      </linearGradient>
      <linearGradient id="denim" x2=".25" y2="1">
        <stop stopColor="#5379a4" /><stop offset="1" stopColor="#163964" />
      </linearGradient>
      <pattern id="floorboards" width="180" height="48" patternUnits="userSpaceOnUse">
        <rect width="180" height="48" fill="#f9f7f0" stroke="none" />
        <path d="M0 0H180M0 12H180M0 24H180M0 36H180M20 0v12m92 0v12m-47 0v12m85 0v12" stroke="#bcb8af" strokeWidth=".85" />
        <path d="M6 6h65m55 2h19M28 19h61m-83 10h48m51 3h54m-79 9h46" stroke="#dfdad2" strokeWidth=".65" />
      </pattern>
      <pattern id="weave" width="4" height="4" patternUnits="userSpaceOnUse">
        <rect width="4" height="4" fill="#ddd8cf" stroke="none" />
        <path d="M0 0h4M0 0v4" stroke="#aaa59c" strokeWidth=".7" />
      </pattern>
      <pattern id="fluting" width="4" height="4" patternUnits="userSpaceOnUse">
        <rect width="4" height="4" fill="#ddd2bd" stroke="none" />
        <path d="M1 0v4" stroke="#887d6a" strokeWidth="1.1" />
      </pattern>
      <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse">
        <path d="M0 5 5 0" stroke="#43484e" strokeWidth=".65" />
      </pattern>
      <filter id="blurShadow" x="-50%" y="-60%" width="200%" height="230%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
      <g id="leaf">
        <path d="M0 0Q-12-17 0-34Q13-16 0 0Z" fill="#758377" />
        <path d="M0 0Q5-12 0-34Q13-16 0 0" fill="#434e49" stroke="none" />
        <path d="M0 2V-25" stroke="#e4e7dc" strokeWidth=".8" />
      </g>
    </defs>
  );
}

function Architecture() {
  return (
    <>
      {/* Floor slab and daylight through the mullions */}
      <path d="M48 357 322 220 682 405 405 548Z" fill="#323841" stroke="none" opacity=".24" filter="url(#blurShadow)" />
      <path d="M48 349v16l348 174v-16Z" fill="#ebeae5" />
      <path d="M396 523v16l274-137v-16Z" fill="#b8b9b7" />
      <path d="M396 523v16l274-137v-16Z" fill="url(#hatch)" opacity=".45" />
      <g transform="matrix(1 .5 -1 .5 322 224)">
        <path d="M0 0H336V262H0Z" fill="url(#floorboards)" />
        <path d="M0 0H336V262H0Z M0 34H223V78H0Z M0 85H223V130H0Z M0 137H223V181H0Z M0 188H223V232H0Z"
          fillRule="evenodd" fill="#454541" opacity=".11" stroke="none" />
      </g>

      {/* Plaster returns and cut edges */}
      <path d="M48 151 322 14 670 188 658 194 322 26 60 157Z" fill="#fff" />
      <path d="M48 151V349L60 355V157Z" fill="white" />
      <path d="M658 194V392L670 386V188Z" fill="#c4c4be" />
      <path d="M658 194V392L670 386V188Z" fill="url(#hatch)" opacity=".55" />
      <g transform="matrix(1 -.5 0 1 60 157)">
        <path d="M0 0H262V198H0Z" fill="#fff" />
        <path d="M0 190H262V198H0Z" fill="#ebeae6" strokeWidth=".9" />
        <g transform="translate(24 18)">
          <rect width="214" height="150" fill="#c8c8c3" />
          <path d="M0 0h214l-8 8H0" fill="#e0dfdc" />
          <rect width="206" height="142" y="8" fill="url(#glass)" />
          <g stroke="none">
            <circle cx="151" cy="54" r="19" fill="#fff" />
            <path d="M0 99 42 74 83 98 141 85 206 109V150H0Z" fill="#e0e6e8" />
            <path d="M0 128 48 98 80 109 156 76 206 99V150H0Z" fill="#c6d2db" />
            {[6,14,23,32,63,81,92,154,167,180,190,199].map((x, i) =>
              <path key={x} transform={`translate(${x} 150) scale(.8 ${.44 + (i % 4) * .19})`}
                d="M-10 0 -4-19H-9L-3-34H-7L0-62 7-34H3L9-19H4L10 0Z" fill="#a1b0b9" />)}
            <path d="M8 100 60 9H78L8 131ZM96 149 176 9H184L105 149Z" fill="white" opacity=".5" />
            <g data-layer="night">
              <rect width="206" height="142" y="8" fill="url(#dusk)" />
              <path d="M0 99 42 74 83 98 141 85 206 109V150H0Z" fill="#273d63" />
              <path d="M0 128 48 98 80 109 156 76 206 99V150H0Z" fill="#101f3c" />
              <path d="M126 20a12 12 0 1 0 12 17q-14 1-12-17" fill="#fffbdc" />
              <path d="M23 33h.1M68 24h.1M39 65h.1M85 43h.1M163 64h.1M175 24h.1M114 72h.1M185 43h.1" stroke="white" strokeWidth="2.6" />
            </g>
          </g>
          <path d="M3 11H203V147H3ZM53 11V147M103 11V147M153 11V147M3 52H203" fill="none" strokeWidth="5" />
          <path d="M6 14H200M56 14V145M106 14V145M156 14V145M6 55H200" strokeWidth="1" stroke="#868b91" fill="none" />
          <path d="M-5 150H218l6 6H1Z" fill="white" />
          <path d="M1 156H224V160H1Z" fill="#edece8" />
        </g>
      </g>
      <g transform="matrix(1 .5 0 1 322 26)">
        <path d="M0 0H336V198H0Z" fill="url(#plaster)" />
        <path d="M0 190H336V198H0Z" fill="#e3e2de" strokeWidth=".9" />
        <path d="M0 27 61 0H83L0 39ZM0 46 94 0H142L0 70Z" fill="white" stroke="none" opacity=".53" />
        <g data-layer="furniture" transform="translate(108 28)">
          <rect x="5" y="4" width="132" height="87" stroke="none" fill="#252c34" opacity=".13" />
          <rect width="132" height="87" fill="#fff" strokeWidth="3.5" />
          <g stroke="none" transform="translate(9 9)">
            <rect width="114" height="69" fill="#edeae3" />
            <circle cx="83" cy="21" r="13" fill="#c6b598" />
            <path d="M0 45Q20 11 46 32T83 42T114 38V69H0Z" fill="#8dabc5" />
            <path d="M0 40Q23 34 45 47T84 50T114 41V69H0Z" fill="#3c638a" />
            <path d="M0 61Q24 51 54 57T114 47V69H0Z" fill="#16375a" />
          </g>
        </g>
      </g>
    </>
  );
}

function Sofa() {
  return (
    <g transform="translate(389 270)" strokeWidth="1.5">
      <path d="M-73 28 5-8 207 92 139 136Z" stroke="none" fill="#252523" opacity=".25" filter="url(#blurShadow)" />
      <path d="M-58 22v12l5 2 2-12m152 81v10l5 2 1-11m16-8v10l5-3 1-10" fill={ink} />
      <path d="M0-54 192 42V90L121 126 -71 30V12L0-23Z" fill="#d8d5cf" strokeLinejoin="round" />
      <path d="M-71 12 121 108V125L-71 29Z" fill="url(#linen)" />
      <path d="M-71 12 0-23 192 73 121 108Z" fill="#b7b4ad" />
      <path d="M-12-46Q-14-52 0-56L190 39Q194 41 193 48V83L181 89V51Z" fill="#e6e4de" />
      <path d="M121 107V87Q121 84 125 82L187 51Q194 48 194 55V86Q194 92 190 94L125 126Q121 128 121 123Z" fill="#d6d3cd" />
      <path d="M108 78 178 43 191 50 121 85Z" fill="#faf9f6" />
      {[0, 56, 112].map(x => (
        <g key={x} transform={`translate(${x} ${x / 2})`}>
          <g transform="matrix(1 .5 -.25 1 0 -53)">
            <rect x="4" y="-3" width="55" height="37" rx="6" fill="#ddd9d1" />
            <rect width="55" height="37" rx="6" fill="url(#linen)" />
            <path d="M1 8Q1 2 8 2H46Q53 2 53 8" strokeWidth=".75" stroke="#afada6" fill="none" />
          </g>
          <path d="M-55 2 -10-20Q-6-22-2-20L45 4Q52 7 46 14L4 35Q0 37-5 35L-56 10Q-62 5-55 2Z" fill="#fff" />
          <path d="M-58 6Q-57 8-53 10L-4 34Q1 36 3 34L50 11V19L3 43Q0 45-5 42L-55 17Q-60 15-58 6Z" fill="url(#linen)" />
        </g>
      ))}
      <path d="M-71 11V-11Q-71-14-66-17L-14-43Q-10-45-6-42L0-39Q4-37 1-33L-57-4V17Z" fill="#fff" />
      <path d="M-71 15V-11Q-71-16-66-14L-59-11Q-56-9-56-4V22Z" fill="#eae8e2" />
      <path d="M-56-7 0-35V-25L-56 3Z" fill="#dedbd6" />
      <g transform="translate(-29 -40) skewY(23)">
        <path d="M0 0Q15 4 32 0Q28 18 32 32Q16 29 0 34Q4 17 0 0Z" fill="url(#denim)" />
        <path d="M2 3 9 8M30 3 25 9M3 31 7 23" fill="none" stroke="#c4d6ed" strokeWidth=".9" />
      </g>
      <g transform="translate(119 35) skewY(12)">
        <path d="M0 0Q16 5 35 0Q33 18 37 33Q16 30 1 34Q4 19 0 0Z" fill="url(#denim)" />
        <path d="M4 4 9 9M33 3 28 8M3 31 9 25" stroke="#c4d6ed" strokeWidth=".9" />
      </g>
      <path d="M98 40Q111 48 126 49Q120 60 121 77Q103 69 92 69Q100 53 98 40Z" fill="#f3ede2" />
      <path d="M98 45 122 54M98 49 121 58M96 60 120 69M95 64 120 73" stroke="#8a7963" strokeWidth="1.6" />
    </g>
  );
}

function Plant() {
  return (
    <g strokeWidth="1.3">
      <ellipse cy="1" cx="7" rx="29" ry="10" opacity=".22" fill="#20201f" stroke="none" filter="url(#blurShadow)" />
      <path d="M-21-34Q-26 4 0 5Q26 4 21-34Z" fill="url(#ceramic)" />
      <ellipse cy="-34" rx="21" ry="8" fill="#eeeae3" />
      <ellipse cy="-33" rx="17" ry="5" fill="#45443d" />
      <path d="M0-32Q-6-86 9-115M-1-38Q-2-75-24-90M0-33Q-1-72 24-79M-5-33Q-12-63-33-65M4-32Q7-56 32-55" fill="none" strokeWidth="2" />
      {[[6,-104,32], [3,-94,-19], [0,-82,65], [-15,-78,-37], [-9,-70,-70],
        [18,-75,14], [14,-66,56], [-18,-57,-78], [-1,-61,-18], [-10,-47,-48],
        [4,-44,35], [13,-51,83], [0,-38,-65]].map(([x,y,a]) => (
        <use key={y} href="#leaf" transform={`translate(${x} ${y}) rotate(${a})`} />
      ))}
    </g>
  );
}

function Lighting() {
  return (
    <g transform="translate(340 265)">
      <ellipse rx="22" ry="10" fill="#45484b" />
      <ellipse cy="-3" rx="21" ry="9" fill="#686c70" />
      <path d="M0-4V-134" strokeWidth="4" />
      <path d="M-30-103 -20-136Q0-145 20-136L30-103Z" fill="url(#ceramic)" />
      <ellipse cy="-103" rx="30" ry="8" fill="#fffcf0" />
      <ellipse cy="-137" rx="20" ry="5" fill="#f6f4ec" />
      <path d="M15-102V-82" strokeWidth="1" /><circle cx="15" cy="-81" r="2" />
    </g>
  );
}

function Rug() {
  return (
    <>
      <rect x="86" y="66" width="194" height="157" rx="2" fill="url(#weave)" stroke="#908a80" />
      <path d="M90 66V223M276 66V223" stroke="#726e66" strokeWidth="3" />
      <path d="M84 66V223M282 66V223" stroke="#98948a" strokeWidth="6" strokeDasharray="1 3" />
      <path d="M95 66V223M271 66V223" stroke="#fdfbf6" strokeWidth="2" />
    </>
  );
}

function CoffeeTable() {
  return (
    <g transform="translate(356 389)" strokeWidth="1.45">
      <ellipse cx="9" cy="3" rx="59" ry="27" opacity=".22" stroke="none" filter="url(#blurShadow)" />
      <path d="M-34-25V0A34 17 0 0 0 34 0V-25Z" fill="url(#fluting)" />
      <path d="M-54-26V-21A54 27 0 0 0 54-21V-26Z" fill="#c8c0b1" />
      <ellipse cy="-26" rx="54" ry="27" fill="#fffcf4" />
      <path d="M-33-24 -11-35 11-24V-19L-11-8 -33-19Z" fill="white" />
      <path d="M-33-24 -11-35 11-24 -11-13Z" fill="#3d5879" />
      <path d="M-25-24 -11-31M-22-22 -15-25" stroke="#fff" strokeWidth=".85" />
      <g transform="translate(17 -31)">
        <path d="M6-9Q15-11 13-5Q12-1 6-2" fill="none" strokeWidth="2" />
        <path d="M-7-11V-2C-7 4 7 4 7-2V-11Z" fill="url(#ceramic)" />
        <ellipse cy="-11" rx="7" ry="3" fill="#625246" />
      </g>
    </g>
  );
}

function LoungeChair() {
  return (
    <g transform="translate(225 347)" strokeWidth="1.65">
      <ellipse rx="52" ry="21" cy="7" cx="6" fill="#333" stroke="none" opacity=".24" filter="url(#blurShadow)" />
      <path d="M-3-40 41-19 43 4 39 6 33-14 -5-31Z" fill="#a49278" />
      <path d="M-9-45 43-19 43-11 -10-36Z" fill="#cdbda6" />
      <path d="M-45-32 -6-51 9-16 -32 4Z" fill="#b1a28d" />
      <path d="M-41-18 -2-38 44-15 0 7Z" fill="#ded3be" />
      <path d="M-41-18 0 3 44-18V-11L0 10 -41-11Z" fill="#a4957f" />
      <path d="M-36-23 -1-40Q3-42 7-40L41-23Q46-20 42-13L3 6Q0 7-5 4L-36-11Q-42-14-36-23Z" fill="url(#denim)" />
      <path d="M-38-20 0-1 43-21" fill="none" stroke="#98bad4" strokeWidth="1" />
      <path d="M-53-47Q-56-53-49-56L-14-73Q-6-76-3-69L8-38 -33-17Z" fill="url(#denim)" />
      <path d="M-52-53Q-46-55-43-48L-33-18 -42-15 -54-48Z" fill="#29476a" />
      <path d="M-43-49 -5-68" stroke="#a2c1dc" strokeWidth="1" />
      <path d="M-51-41 -44-44 -29-13 -36-9Z" fill="#cbb79b" />
      <path d="M-45-20 -43 3 -39 5 -37-16 0 2 2 22 7 20 7-4Z" fill="#ac9d88" />
      <path d="M-46-31 -40-34 9-10 3-6Z" fill="#efe3d2" />
      <path d="M-46-31 3-6 9-10V-3L3 0 -46-24Z" fill="#c1ae90" />
    </g>
  );
}

function Sideboard() {
  return (
    <g transform="translate(383 470)" strokeWidth="1.45">
      <path d="M2-39 94-85 130-67 38-21Z" fill="#f3eada" />
      <path d="M2-39V-4L38 14V-21Z" fill="#c6b598" />
      <g transform="matrix(1 -.5 0 1 38 -21)">
        <path d="M0 0H92V35H0Z" fill="url(#fluting)" />
        <path d="M0 4H92M32 4V35M61 4V35M4 35V42H8V35M83 35V42H87V35" fill={ink} />
        <path d="M13 10h6M44 10h6M74 10h6" strokeWidth="2" />
      </g>
      <g transform="translate(42 -39)">
        <path d="M-21-9 0-19 20-9V0L0 10 -21 0Z" fill="white" />
        <path d="M-21-9 0-19 20-9 0 1Z" fill="#9ba99e" />
        <path d="M-21-4 0 6 20-4" fill="none" />
      </g>
      <g transform="translate(90 -63)">
        <path d="M-9-22C-5-14-19-10-11 0Q0 6 11 0C19-10 5-14 9-22Z" fill="url(#ceramic)" />
        <ellipse cy="-22" rx="9" ry="3" fill="#72736b" />
        <path d="M0-21 -6-52M2-22 9-45" fill="none" />
        <use href="#leaf" transform="translate(-4 -41) rotate(-52) scale(.54)" />
        <use href="#leaf" transform="translate(-6 -47) rotate(5) scale(.48)" />
        <use href="#leaf" transform="translate(5 -33) rotate(48) scale(.6)" />
      </g>
    </g>
  );
}

function Dimensions({ flat = false }: { flat?: boolean }) {
  return (
    <g data-layer="dimensions" fill="none" stroke="#505961" strokeWidth="1.15">
      {[
        { transform: flat ? "translate(108 542)" : "translate(33 394) rotate(26.565)", width: flat ? 504 : 376, label: "5.40 m" },
        { transform: flat ? "translate(64 497) rotate(-90)" : "translate(432 561) rotate(-26.565)", width: flat ? 393 : 293, label: "4.20 m" },
      ].map(({ transform, width, label }) => (
        <g key={label} transform={transform}>
          <path d={`M-8 0H${width/2-46}m92 0H${width+8}M0-19V9M${width}-19V9`} />
          <path d={`M-5 5 5-5M${width-5} 5l10-10`} strokeWidth="2.2" />
          <text x={width/2} y="6" stroke="none" fill="#414a55" fontSize="18" fontFamily="Consolas, monospace" textAnchor="middle">{label}</text>
        </g>
      ))}
    </g>
  );
}

export function Cutaway() {
  return (
    <svg viewBox="0 0 720 594" aria-hidden="true" stroke={ink} strokeWidth="1.85" strokeLinejoin="round" strokeLinecap="round">
      <Materials />
      <Architecture />
      <g data-layer="furniture">
        <g transform="matrix(1 .5 -1 .5 322 224)"><Rug /></g>
        <Lighting />
        <Sofa />
        <LoungeChair />
        <g transform="translate(122 352)"><Plant /></g>
        <CoffeeTable />
        <Sideboard />
      </g>
      <g data-layer="night" clipPath="url(#room-silhouette)" stroke="none">
        <rect width="720" height="594" fill="#071942" opacity=".59" />
        <g data-layer="furniture">
          <ellipse cx="340" cy="153" rx="174" ry="204" fill="url(#lamplight)" />
          <path d="M310 162 320 129Q340 120 360 129L370 162Q340 170 310 162Z" fill="#fff4ce" />
          <ellipse cx="340" cy="162" rx="30" ry="7" fill="#fffce8" />
        </g>
      </g>
      <Dimensions />
    </svg>
  );
}

export function FloorPlan() {
  return (
    <svg viewBox="0 0 720 594" aria-hidden="true" stroke={ink} strokeWidth="1.25" strokeLinejoin="round">
      <g transform="translate(108 104) scale(1.5)">
        <rect x="-7" y="-7" width="350" height="276" fill="url(#floorboards)" strokeWidth="2" />
        <path d="M0 238V262H336V0H0V24" strokeWidth="10" fill="none" />
        <path d="M0 24V238M-5 24V238M5 24V238M-5 77H5M-5 130H5M-5 183H5" />
        <path d="M336 89V149" stroke="#f9f7f0" strokeWidth="14" />
        <g data-layer="furniture">
          <Rug />
          <circle cx="50" cy="32" r="21" fill="white" />
          <circle cx="50" cy="32" r="5" fill="#ccc9c1" />
          <rect x="80" y="13" width="192" height="71" rx="5" fill="#e6e4de" />
          {[92,148,204].map(x => (
            <g key={x}>
              <rect x={x} y="27" width="56" height="57" rx="4" fill="white" />
              <rect x={x} y="14" width="56" height="17" rx="4" fill="#f1f0eb" />
            </g>
          ))}
          <rect x="97" y="27" width="28" height="23" rx="3" transform="rotate(18 111 38)" fill="#35567d" />
          <rect x="226" y="27" width="28" height="23" rx="3" transform="rotate(-16 240 38)" fill="#35567d" />
          <rect x="47" y="133" width="55" height="64" rx="5" fill="#cbb79b" />
          <rect x="49" y="139" width="53" height="52" rx="4" fill="#466992" />
          <rect x="43" y="140" width="14" height="50" rx="4" fill="#35567d" />
          <circle cx="182" cy="148" r="38" fill="#fffcf4" />
          <rect x="160" y="146" width="21" height="19" fill="#3d5879" />
          <circle cx="191" cy="139" r="5" fill="white" />
          <rect x="279" y="153" width="36" height="92" fill="#e7dcc9" />
          <path d="M279 184H315M279 215H315" />
          <circle cx="297" cy="170" r="9" fill="white" />
          <rect x="287" y="218" width="20" height="18" fill="#9ba99e" />
          <g transform="translate(30 228) scale(.74)">
            <circle r="22" fill="white" />
            {Array.from({ length: 10 }, (_, i) => <use key={i} href="#leaf" transform={`rotate(${i*36}) scale(1 ${i%2 ? 1.15 : .85})`} />)}
          </g>
        </g>
        <path d="M336 89H276V92H336M276 92A60 57 0 0 0 336 149" fill="none" />
        <g data-layer="night" stroke="none" clipPath="url(#plan-interior)">
          <rect width="336" height="262" fill="#071942" opacity=".59" />
          <g data-layer="furniture">
            <ellipse cx="50" cy="32" rx="126" ry="126" fill="url(#lamplight)" />
            <circle cx="50" cy="32" r="20" fill="#fff4ce" />
          </g>
        </g>
      </g>
      <Dimensions flat />
    </svg>
  );
}
