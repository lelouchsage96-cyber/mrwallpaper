import { useId } from "react";
import { layoutClock } from "@/lib/clock-digits";

/* The phone around a wallpaper, drawn as shapes: no pictures or fonts to load.
   Units: the screen is 1290 x 2796, the whole phone 1390.6 x 2896.6. */
const BODY = "M338 0L1052 0C1171 0 1230 0 1275 23A212 212 0 0 1 1368 116C1391 161 1391 220 1391 338L1391 2558C1391 2677 1391 2736 1368 2781A212 212 0 0 1 1275 2874C1230 2897 1171 2897 1052 2897L338 2897C220 2897 161 2897 116 2874A212 212 0 0 1 23 2781C0 2736 0 2677 0 2558L0 338C0 220 0 161 23 116A212 212 0 0 1 116 23C161 0 220 0 338 0Z";
const BAND = "M332 12L1059 12C1171 12 1227 12 1270 33A200 200 0 0 1 1357 121C1379 164 1379 220 1379 332L1379 2565C1379 2677 1379 2733 1357 2776A200 200 0 0 1 1270 2863C1227 2885 1171 2885 1059 2885L332 2885C220 2885 164 2885 121 2863A200 200 0 0 1 33 2776C12 2733 12 2677 12 2565L12 332C12 220 12 164 33 121A200 200 0 0 1 121 33C164 12 220 12 332 12Z";
const GLASS = "M325 23L1066 23C1172 23 1224 23 1265 44A188 188 0 0 1 1347 126C1367 166 1367 219 1367 325L1367 2572C1367 2678 1367 2730 1347 2771A188 188 0 0 1 1265 2853C1224 2873 1172 2873 1066 2873L325 2873C219 2873 166 2873 126 2853A188 188 0 0 1 44 2771C23 2730 23 2678 23 2572L23 325C23 219 23 166 44 126A188 188 0 0 1 126 44C166 23 219 23 325 23Z";

/** Side buttons: left or right, top and bottom. */
const BUTTONS = [
  [-7.7, 498, 96],
  [-7.7, 695, 180],
  [-7.7, 927, 180],
  [1367.4, 759, 290],
] as const;

export function PhoneFrame() {
  const id = useId();
  return (
    <svg className="mw-phone-frame" viewBox="0 0 1390.6 2896.6" aria-hidden="true">
      <linearGradient id={`${id}m`}>
        <stop offset="0" stopColor="#6a696f" />
        <stop offset=".12" stopColor="#56555a" />
        <stop offset=".5" stopColor="#3a393d" />
        <stop offset=".88" stopColor="#56555a" />
        <stop offset="1" stopColor="#5b5a5f" />
      </linearGradient>
      <linearGradient id={`${id}b`} x2="0" y2="1">
        <stop offset="0" stopColor="#121113" />
        <stop offset=".06" stopColor="#605f64" />
        <stop offset=".94" stopColor="#56555a" />
        <stop offset="1" stopColor="#0d0d0e" />
      </linearGradient>
      {BUTTONS.map(([x, y, height]) => (
        <rect key={y} x={x} y={y} width="31" height={height} rx="6" fill={`url(#${id}b)`} />
      ))}
      <path d={BODY} fill={`url(#${id}m)`} stroke="#000" strokeOpacity=".42" strokeWidth="2.5" />
      <path d="M0 216h24v9H0zM1367 216h24v9h-24zM0 2672h24v9H0zM1367 2672h24v9h-24zM1166 0h9v24h-9zM216 2873h9v24h-9z" fillOpacity=".28" />
      <g fill="none">
        <path d={BAND} stroke="#fff" strokeOpacity=".12" strokeWidth="7" />
        <path d={BAND} stroke="#fff" strokeOpacity=".22" strokeWidth="2.3" />
        <path d={GLASS} stroke="#000" strokeOpacity=".38" strokeWidth="11" />
      </g>
      <path d={GLASS} fill="#020203" stroke="#fff" strokeOpacity=".13" strokeWidth="1.6" />
    </svg>
  );
}

/** The clock in clear glass: a light tint, a bright edge at the top left, a
    darker one at the bottom right and a soft shadow around it. Made with
    shapes and masks only, which stay sharp and cost nothing to keep on screen. */
export function GlassClock({ time }: { time: string }) {
  const id = useId();
  const { glyphs, dots, dotRadius, width } = layoutClock(time);
  const shape = `#${id}c`;
  const area = { x: -40, y: -40, width: width + 80, height: 893, maskUnits: "userSpaceOnUse" } as const;
  return (
    <svg
      className="mw-lock-glass"
      viewBox={`${(width - 1290) / 2} 0 1290 813`}
      role="img"
      aria-label={time}
    >
      <defs>
        <g id={`${id}c`}>
          {glyphs.map((g, i) => (
            <path key={i} d={g.d} transform={`translate(${g.x})`} />
          ))}
          {dots.map((dot) => (
            <circle key={dot.y} cx={dot.x} cy={dot.y} r={dotRadius} />
          ))}
        </g>
        <mask id={`${id}o`} {...area}>
          <rect x="-40" y="-40" width={width + 80} height="893" fill="#fff" />
          <use href={shape} fill="#000" />
        </mask>
        <mask id={`${id}l`} {...area}>
          <use href={shape} fill="#f2f2f2" />
          <use href={shape} x="3" y="3.5" fill="#737373" />
          <use href={shape} x="7" y="8" fill="#474747" />
          <use href={shape} x="11" y="13" fill="#212121" />
          <use href={shape} x="16" y="19" fill="#000" />
        </mask>
        <mask id={`${id}d`} {...area}>
          <use href={shape} fill="#fff" />
          <use href={shape} x="-3" y="-3.6" fill="#808080" />
          <use href={shape} x="-8" y="-9.6" fill="#000" />
        </mask>
      </defs>
      <g className="mw-clock-shadow" mask={`url(#${id}o)`} fill="none" stroke="#000" strokeLinejoin="round">
        <use href={shape} y="1" strokeWidth="5" strokeOpacity=".24" />
        <use href={shape} y="1" strokeWidth="10" strokeOpacity=".18" />
        <use href={shape} y="1" strokeWidth="18" strokeOpacity=".12" />
      </g>
      <use className="mw-clock-body" href={shape} />
      <rect className="mw-clock-dark" mask={`url(#${id}d)`} x="-40" y="-40" width={width + 80} height="893" />
      <rect mask={`url(#${id}l)`} x="-40" y="-40" width={width + 80} height="893" fill="#fff" />
    </svg>
  );
}

const TORCH =
  "M-13-41h26a4 4 0 0 1 4 4v1.5a4 4 0 0 1-4 4h-26a4 4 0 0 1-4-4V-37a4 4 0 0 1 4-4ZM-17-27.5H17C17-14 10.5-13 10.5-3V34Q10.5 41 3.5 41H-3.5Q-10.5 41-10.5 34V-3C-10.5-13-17-14-17-27.5ZM0-3a4 4 0 0 1 4 4v8a4 4 0 0 1-8 0V1a4 4 0 0 1 4-4Z";
const CAMERA =
  "M-30-22h6C-18-22-18-34-10-34H10C18-34 18-22 24-22h6Q42-22 42-10V20Q42 32 30 32H-30Q-42 32-42 20V-10Q-42-22-30-22ZM19 4a19 19 0 1 1-38 0a19 19 0 1 1 38 0ZM13 4a13 13 0 1 1-26 0a13 13 0 1 1 26 0Z";

/** Torch or camera button at the bottom of the lock screen. */
export function LockButton({ kind }: { kind: "torch" | "camera" }) {
  const id = useId();
  return (
    <span className="mw-lock-btn" data-kind={kind} aria-hidden="true">
      <svg viewBox="-81.3 -81.3 162.6 162.6">
        <linearGradient id={id} x2=".35" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".8" />
          <stop offset=".35" stopColor="#fff" stopOpacity=".18" />
          <stop offset=".7" stopColor="#fff" stopOpacity=".12" />
          <stop offset="1" stopColor="#fff" stopOpacity=".5" />
        </linearGradient>
        <circle r="80" fill="none" stroke={`url(#${id})`} strokeWidth="2.6" />
        <path d={kind === "torch" ? TORCH : CAMERA} fill="#fff" fillRule="evenodd" />
      </svg>
    </span>
  );
}
