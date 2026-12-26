// Rounded joints and a circular head echo the gesture signs. All poses share
// the same ground line, so a guide can swap them without moving the feet.
const ink = '#101d46';
const line = (d, width, color = ink) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const head = (x,y) => `<circle cx="${x}" cy="${y}" r="23"/>`;
const vest = `<path fill="var(--team)" stroke="${ink}" stroke-width="6"
  d="M60 85Q60 70 76 70H124Q140 70 140 85L132 155Q131 164 121 164H79Q69 164 68 155Z"/>
  <path d="M68 131L135 111L134 122L69 142Z" opacity=".18"/>`;
function figure(body){
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" fill="${ink}" aria-hidden="true">${body}</svg>`;
}
const legs = line('M78 155L72 216L66 267H54M122 155L128 216L134 267H146M78 159H122',26);
const relaxed = 'M71 83L46 120L44 163';
const lifted = 'M71 83L32 73L29 27';
function upright(left,right,front=''){
  return figure(legs + line(left,19) + `<g transform="translate(200 0) scale(-1 1)">${line(right,19)}</g>`
    + vest + head(100,37) + front);
}
const stand = upright(relaxed,relaxed);
const go = upright(lifted,lifted);
const hand = upright(lifted,relaxed);
const no = upright('M71 83L46 125L58 137','M71 83L46 125L58 137',
  line('M58 137L129 82',18) + line('M142 137L71 82',26,'var(--team)') + line('M142 137L71 82',18));
const squat = figure(
  line('M78 208L48 203L55 267H43M122 208L152 203L145 267H157M78 208H122',26)
  + line('M73 145L42 171L81 149M127 145L158 171L119 149',19)
  + `<g transform="translate(0 79) scale(1 .78)">${vest}</g>` + head(100,101)
  + line('M42 171L94 141H106L158 171',17));
// Profile faces right. Hip crease level with knee, heel planted.
const squatSide = figure(line('M52 205L122 202L102 267H128',26)
  + `<g transform="translate(52 200) rotate(29) translate(-100 -159) scale(.8 1) translate(25 0)">${vest}</g>`
  + head(116,93) + line('M91 136L139 140L187 139',19));

export const FIGURES = { stand, squat, squatSide, go, hand, no };

function platform(x, pose, side){
  return `<g class="${side}" transform="translate(${x} 0)">
    <ellipse cx="100" cy="279" rx="96" ry="19" opacity=".15"/>
    <ellipse cx="100" cy="271" rx="94" ry="20" fill="${ink}"/>
    <ellipse cx="100" cy="267" rx="90" ry="18" fill="var(--team)"/>
    <ellipse cx="100" cy="265" rx="77" ry="13" fill="white"/>
    ${pose.replace('<svg ', '<svg width="200" height="300" ')}
  </g>`;
}

export function mountArt(){
  const scene = document.querySelector('.demo');
  scene.innerHTML = `<svg viewBox="0 0 460 305" fill="${ink}">
    <path d="M230 45V275" stroke="${ink}" stroke-width="3" stroke-dasharray="6 13" opacity=".3"/>
    ${platform(12,stand,'side0')}${platform(248,squat,'side1')}
    ${line('M276 108L276 60M261 74L276 59L291 74',9)}
    ${line('M196 166V214M181 200L196 215L211 200',9)}
  </svg>`;
  document.querySelector('.champion').innerHTML = `<svg viewBox="0 0 320 312">
    <g fill="var(--team)">
      <path d="M28 56l16 42-15 4L14 64ZM280 59l18 8-24 41-10-6ZM12 145l39 11-4 12-40-5ZM270 152l39-17 5 18-41 11Z"/>
      <ellipse cx="160" cy="280" rx="109" ry="25"/>
    </g>
    <ellipse cx="160" cy="276" rx="91" ry="17" fill="${ink}"/>
    <g class="salute">${go.replace('<svg ', '<svg x="60" width="200" height="300" ')}</g>
  </svg>`;
}
