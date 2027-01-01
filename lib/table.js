// The rules of the table map: naming squares, and who can see what.
const BLOCKS_SIGHT = 'TP#';

// A, B ... Z, AA, AB ...
export const columnName = (x) => (x >= 26 ? String.fromCharCode(64 + Math.floor(x / 26)) : '') + String.fromCharCode(65 + (x % 26));
export const squareName = ({ x, y }) => `${columnName(x)}${y + 1}`;

export function parseSquare(text) {
  const found = /^([A-Z]{1,2})(\d{1,2})$/.exec(String(text ?? '').toUpperCase());
  if (!found) return null;
  const x = [...found[1]].reduce((sum, c) => sum * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return { x, y: Number(found[2]) - 1 };
}

// Squares seen from one spot: open ground in a clear line, and the trees and rocks around it.
export function sight(rows, from, reach) {
  const seen = new Set();
  const blocks = (x, y) => BLOCKS_SIGHT.includes(rows[y][x]);
  const clear = (x, y) => {
    const steps = Math.max(Math.abs(x - from.x), Math.abs(y - from.y)) * 4;
    for (let i = 1; i < steps; i++) {
      const sx = Math.round(from.x + ((x - from.x) * i) / steps);
      const sy = Math.round(from.y + ((y - from.y) * i) / steps);
      if ((sx !== from.x || sy !== from.y) && (sx !== x || sy !== y) && blocks(sx, sy)) return false;
    }
    return true;
  };
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[0].length; x++) {
      const here = x === from.x && y === from.y;
      if (!here && (blocks(x, y) || Math.hypot(x - from.x, y - from.y) > reach || !clear(x, y))) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = rows[y + dy]?.[x + dx];
          if (next && ((!dx && !dy) || BLOCKS_SIGHT.includes(next))) seen.add(`${x + dx},${y + dy}`);
        }
      }
    }
  }
  return seen;
}
