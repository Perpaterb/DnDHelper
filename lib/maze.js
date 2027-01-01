import { seeded, shuffle } from './random.js';

// A maze of T (trees) and . (grass), entered on the left and left on the right.
// A few walls are opened so that patrols can be dodged by another way round.
export function makeMaze(cols, rows, seed, loops = 0.06) {
  const random = seeded(seed);
  const grid = Array.from({ length: rows }, () => Array(cols).fill('T'));
  const inside = (x, y) => x > 0 && y > 0 && x < cols - 1 && y < rows - 1;
  const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const stack = [[1, 1]];
  grid[1][1] = '.';
  while (stack.length) {
    const [x, y] = stack.at(-1);
    const next = shuffle(ways, random).find(([dx, dy]) => inside(x + 2 * dx, y + 2 * dy) && grid[y + 2 * dy][x + 2 * dx] === 'T');
    if (!next) { stack.pop(); continue; }
    const [dx, dy] = next;
    grid[y + dy][x + dx] = '.';
    grid[y + 2 * dy][x + 2 * dx] = '.';
    stack.push([x + 2 * dx, y + 2 * dy]);
  }
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] === 'T' && (x + y) % 2 === 1 && random() < loops) grid[y][x] = '.';
    }
  }
  const middle = Math.floor(rows / 4) * 2 + 1;
  const start = [0, middle];
  const end = [cols - 1, middle];
  grid[middle][0] = grid[middle][cols - 1] = '.';
  return { rows: grid.map((r) => r.join('')), start, end };
}

// The shortest walk between two squares, or null. Anything but trees, rock and water can be walked on.
export const canWalk = (square) => Boolean(square) && !'TP#~'.includes(square);

export function findPath(rows, start, end, allowed = () => true) {
  const key = ([x, y]) => `${x},${y}`;
  const from = new Map([[key(start), null]]);
  const queue = [start];
  while (queue.length) {
    const at = queue.shift();
    if (key(at) === key(end)) {
      const path = [];
      for (let p = at; p; p = from.get(key(p))) path.unshift(p);
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = [at[0] + dx, at[1] + dy];
      const square = rows[to[1]]?.[to[0]];
      if (canWalk(square) && !from.has(key(to)) && allowed(to)) {
        from.set(key(to), at);
        queue.push(to);
      }
    }
  }
  return null;
}
