/**
 * Lock screen clock digits: tall, thin outlines, drawn as shapes so no font has
 * to load. Taken from Roboto Flex (SIL Open Font Licence, see
 * public/fonts/clock-digits-OFL.txt); 6 and 9 are redrawn.
 * Units: the phone screen is 1290 wide. Each digit is 813 tall, top at y = 0.
 */
export const DIGIT_ADVANCE = 244;
export const DIGIT_HEIGHT = 813;

/** Left and right edge of the ink, then the outline. */
const DIGITS: Record<string, readonly [left: number, right: number, d: string]> = {
  "0": [23, 222, "M23 673Q23 753 48 786Q74 819 122 819Q169 819 195 786Q222 753 222 673L222 142Q222 63 196 29Q170 -5 122 -5Q74 -5 48 29Q23 64 23 142ZM81 680L81 138Q81 82 91 67Q101 52 122 52Q143 52 153 67Q163 82 163 138L163 680Q163 732 153 748Q143 764 122 764Q101 764 91 748Q81 732 81 680Z"],
  "1": [17, 172, "M112 813L172 813L172 0L125 0L17 60L17 124L112 69Z"],
  "2": [15, 236, "M15 813L236 813L236 756L79 756L167 436Q186 362 205 296Q225 230 225 144Q225 61 198 28Q172 -5 123 -5Q77 -5 48 25Q19 56 20 143L20 247L76 247L76 156Q76 88 86 69Q97 51 120 51Q145 51 156 74Q167 97 167 150Q167 219 149 288Q131 357 116 420L15 764Z"],
  "3": [12, 226, "M12 682Q12 753 44 786Q75 819 118 819Q175 819 200 758Q226 697 226 576Q226 466 208 422Q190 378 154 370L154 368Q186 357 204 318Q222 279 222 192Q222 77 196 36Q170 -5 120 -5Q76 -5 49 28Q22 61 22 130L22 241L79 241L79 139Q79 89 90 70Q100 51 120 51Q143 51 153 76Q163 100 163 196Q163 278 146 312Q128 346 89 345L60 345L60 399L96 399Q130 399 149 429Q167 460 167 575Q167 692 156 728Q145 764 118 764Q95 764 82 746Q70 727 70 679L70 573L12 573Z"],
  "4": [4, 238, "M131 813L189 813L189 2L130 2L4 555L4 607L238 607L238 550L163 550L150 553L56 553L132 212L134 212L134 577L131 584Z"],
  "5": [14, 225, "M14 675Q14 752 45 785Q76 819 120 819Q174 819 199 770Q225 721 225 554Q225 411 205 353Q185 295 136 295Q116 295 102 303Q88 310 78 323L84 58L211 58L211 2L31 2L22 417L74 422Q78 375 88 362Q99 348 119 348Q144 348 155 378Q166 408 166 554Q166 706 155 735Q144 764 119 764Q94 764 83 746Q72 728 72 675L72 573L14 573Z"],
  "6": [23, 222, "M222 455Q222 375 196 343Q171 310 123 310Q75 309 49 342Q23 375 23 455L23 672Q23 751 49 785Q75 819 123 819Q171 819 196 785Q222 750 222 672ZM163 449L163 676Q163 732 153 747Q143 762 123 762Q102 762 92 747Q81 732 81 676L81 449Q81 396 92 380Q102 365 123 365Q143 365 153 380Q163 396 163 449ZM222 249L222 141Q222 61 196 28Q171 -5 123 -5Q75 -5 49 28Q23 61 23 141L23 672L81 672L81 134Q81 82 92 66Q102 50 123 50Q143 50 153 66Q163 82 163 134L163 249Z"],
  "7": [15, 210, "M55 813L116 813L210 52L210 2L15 2L15 58L153 58Z"],
  "8": [-5, 215, "M-5 603Q-5 729 25 774Q55 819 105 819Q154 819 185 776Q215 732 215 603Q215 485 200 444Q185 402 155 394L155 393Q176 383 190 351Q204 318 204 202Q204 79 178 37Q152 -4 105 -4Q57 -4 32 39Q6 82 6 202Q6 318 19 350Q33 382 54 394L54 394Q26 407 11 446Q-5 485 -5 603ZM53 600Q53 502 63 461Q72 419 105 419Q137 419 147 462Q157 505 157 600Q157 693 146 729Q135 765 105 765Q75 765 64 730Q53 695 53 600ZM62 204Q62 94 70 72Q78 49 105 49Q132 49 140 75Q148 101 148 204Q148 308 139 337Q130 367 105 367Q79 367 70 341Q62 314 62 204Z"],
  "9": [23, 222, "M23 359Q23 439 48 471Q74 504 122 504Q169 505 195 472Q222 439 222 359L222 142Q222 63 196 29Q170 -5 122 -5Q74 -5 48 29Q23 64 23 142ZM81 365L81 138Q81 82 91 67Q101 52 122 52Q143 52 153 67Q163 82 163 138L163 365Q163 418 153 434Q143 449 122 449Q101 449 91 434Q81 418 81 365ZM23 565L23 673Q23 753 48 786Q74 819 122 819Q169 819 195 786Q222 753 222 673L222 142L163 142L163 680Q163 732 153 748Q143 764 122 764Q101 764 91 748Q81 732 81 680L81 565Z"],
};

const COLON = { side: 30, dot: 89, at: [228, 580] } as const;

export type ClockGlyph = { d: string; x: number };

/** Lay out a time such as "9:41". Anything but digits and one ":" is left out. */
export function layoutClock(time: string): { glyphs: ClockGlyph[]; dots: { x: number; y: number }[]; dotRadius: number; width: number } {
  const glyphs: ClockGlyph[] = [];
  const dots: { x: number; y: number }[] = [];
  let x = 0;
  let left = Infinity;
  let right = -Infinity;
  for (const ch of time) {
    if (ch === ":") {
      const center = x + COLON.side + COLON.dot / 2;
      for (const y of COLON.at) dots.push({ x: center, y });
      x += COLON.side * 2 + COLON.dot;
      continue;
    }
    const digit = DIGITS[ch];
    if (!digit) continue;
    left = Math.min(left, x + digit[0]);
    right = Math.max(right, x + digit[1]);
    glyphs.push({ d: digit[2], x });
    x += DIGIT_ADVANCE;
  }
  if (!glyphs.length) return { glyphs, dots: [], dotRadius: COLON.dot / 2, width: 0 };
  return {
    glyphs: glyphs.map((g) => ({ ...g, x: g.x - left })),
    dots: dots.map((d) => ({ ...d, x: d.x - left })),
    dotRadius: COLON.dot / 2,
    width: right - left,
  };
}

/** "9:41" for the drawn clock: the visitor's own 12 or 24 hour style, always in 0-9. */
export function clockText(localTime: string, now: Date): string {
  const parts = localTime.match(/^\s*(\d{1,2})\D(\d{2})/);
  if (parts) return `${parts[1]}:${parts[2]}`;
  return `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
}
