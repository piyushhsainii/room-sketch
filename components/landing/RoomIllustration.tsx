import apartment from "./apartment.json";

const { width, depth, partition, bedroomDepth, bedroomDoor, bathroomDoor, entry } = apartment;
// Orthographic camera scales and angles from scripts/hero-apartment.py.
const scale = 720 / 12.25;
const left = (720 - width * scale) / 2;
const top = (594 - depth * scale) / 2;

function Dimension({ x, y, length, metres, angle = 0 }: {
  x: number; y: number; length: number; metres: number; angle?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} fill="none" stroke="#505961" strokeWidth="1.15">
      <path d={`M-7 0H${length/2-45}m90 0H${length+7}M0-11V11M${length}-11V11`} />
      <path d={`M-5 5 5-5M${length-5} 5l10-10`} strokeWidth="2" />
      <text x={length/2} y="6" stroke="none" fill="#36404a" fontSize="18" fontFamily="Consolas, monospace" textAnchor="middle">
        {metres.toFixed(2)} m
      </text>
    </g>
  );
}

export function Cutaway() {
  const azimuth = 36 * Math.PI / 180;
  const elevation = 39 * Math.PI / 180;
  const factor = 720 / 13.95;
  const dx = width * Math.cos(azimuth) * factor;
  const dy = width * Math.sin(azimuth) * Math.sin(elevation) * factor;
  const dz = depth * Math.sin(azimuth) * factor;
  const rise = depth * Math.cos(azimuth) * Math.sin(elevation) * factor;
  const frontX = 360 + (dx - dz) / 2;
  const frontY = 297 + (dy + rise) / 2 + 1.16 * Math.cos(elevation) * factor;
  return (
    <svg viewBox="0 0 720 594" aria-hidden="true" data-layer="dimensions">
      <Dimension x={frontX-dx-16} y={frontY-dy+39} length={Math.hypot(dx,dy)}
        metres={width} angle={Math.atan2(dy,dx)*180/Math.PI} />
      <Dimension x={frontX+26} y={frontY+33} length={Math.hypot(dz,rise)}
        metres={depth} angle={-Math.atan2(rise,dz)*180/Math.PI} />
    </svg>
  );
}

function Door({ x, z, span, angle = 0 }: { x: number; z: number; span: number; angle?: number }) {
  return (
    <g transform={`translate(${x} ${z}) rotate(${angle})`} stroke="currentColor" fill="none">
      <path d={`M0 0H${span}v.045H0Z`} strokeWidth=".023" />
      <path d={`M${span} 0A${span} ${span} 0 0 1 0 ${span}`} strokeWidth=".021" />
    </g>
  );
}

export function FloorPlan() {
  const right = 720 - left;
  const bottom = 594 - top;
  const split = left + partition * scale;
  return (
    <svg viewBox="0 0 720 594" aria-hidden="true">
      <g transform={`translate(${left} ${top}) scale(${scale})`}>
        <Door x={partition} z={bedroomDoor-.45} span={.9} />
        <Door x={partition} z={bathroomDoor-.43} span={.86} />
        <Door x={entry-.48} z={depth} span={.96} angle={-90} />
      </g>
      <g data-layer="dimensions">
        <Dimension x={left} y={bottom+45} length={width*scale} metres={width} />
        <Dimension x={left-43} y={bottom} length={depth*scale} metres={depth} angle={-90} />
        <Dimension x={left} y={top-40} length={partition*scale} metres={partition} />
        <Dimension x={split} y={top-40} length={right-split} metres={width-partition} />
        <Dimension x={right+43} y={bottom} length={(depth-bedroomDepth)*scale} metres={depth-bedroomDepth} angle={-90} />
        <Dimension x={right+43} y={top+bedroomDepth*scale} length={bedroomDepth*scale} metres={bedroomDepth} angle={-90} />
      </g>
    </svg>
  );
}
