// Makes puzzles in two halves: what the players see, and the answer that stays with the DM.
import { shuffle } from './random.js';

const EASY = [[1, 0], [0, 1], [1, 1]];
const HARD = [...EASY, [-1, 0], [0, -1], [1, -1]];
// No vowels, so random filling does not spell anything surprising.
const FILL = 'BCDGHLMNPRSTVWY';

// Every place a word appears, counting a palindrome's two directions once.
export function findWord(grid, word) {
  const found = [];
  const size = grid.length;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if ((dx || dy) && [...word].every((c, i) => grid[y + dy * i]?.[x + dx * i] === c)) found.push({ x, y, dx, dy });
        }
      }
    }
  }
  return word === [...word].reverse().join('') ? found.slice(0, found.length / 2) : found;
}

function wordSearch({ words, secret, size, hard }, random) {
  const ways = hard ? HARD : EASY;
  const all = secret ? [...words, secret.word] : words;
  for (let attempt = 0; attempt < 400; attempt++) {
    const grid = Array.from({ length: size }, () => Array(size).fill(''));
    const placed = [...all].sort((a, b) => b.length - a.length).every((word) => {
      for (let t = 0; t < 200; t++) {
        const [dx, dy] = ways[Math.floor(random() * ways.length)];
        const x = Math.floor(random() * size);
        const y = Math.floor(random() * size);
        if (![...word].every((c, i) => ['', c].includes(grid[y + dy * i]?.[x + dx * i]))) continue;
        [...word].forEach((c, i) => { grid[y + dy * i][x + dx * i] = c; });
        return true;
      }
      return false;
    });
    if (!placed) continue;
    const full = grid.map((row) => row.map((c) => c || FILL[Math.floor(random() * FILL.length)]).join(''));
    const places = all.map((word) => ({ word, at: findWord(full, word) }));
    if (places.some((p) => p.at.length !== 1)) continue;
    return {
      shown: { grid: full, words, secretClue: secret?.clue ?? null },
      answer: places.map(({ word, at: [{ x, y, dx, dy }] }) => ({ word, column: x + 1, row: y + 1, across: dx, down: dy })),
    };
  }
  return null;
}

function tiles({ words }, random) {
  return {
    shown: {
      words: words.map(({ word, clue }) => {
        let letters = word;
        while (letters === word) letters = shuffle([...word], random).join('');
        return { clue, letters };
      }),
    },
    answer: words.map((w) => w.word),
  };
}

function jigsaw({ cols, rows }, random) {
  const signs = (h, w) => Array.from({ length: h }, () => Array.from({ length: w }, () => (random() < 0.5 ? 1 : -1)));
  const order = shuffle(Array.from({ length: cols * rows }, (_, i) => i), random);
  // across: the joins between side-by-side pieces. down: the joins between a piece and the one below.
  return { shown: { cols, rows, across: signs(rows, cols - 1), down: signs(rows - 1, cols), order }, answer: 'The finished picture' };
}

export const makePuzzle = (input, random) => ({ wordsearch: wordSearch, tiles, jigsaw })[input.type](input, random);
