// The rules only cats have: nine lives, getting sleepy, naps and hairballs.
// A hero is a cat, as far as the rules care, when it has lives.
export const LIVES = 9;
export const YAWNING = 3; // as sleepy as a cat can get
const NAP_HEARTS = 2;

export const isCat = (hero) => hero.lives !== undefined;
export const isFood = (item) => /^food:/i.test(item);

// At zero hearts a cat is back on its paws, one life down. On the last life it stays knocked out.
export function loseLife(hero) {
  if (!isCat(hero) || hero.hearts > 0 || hero.lives <= 1) return { hero, lost: null };
  const items = hero.items.filter((i) => !isFood(i));
  const lives = hero.lives - 1;
  return { hero: { ...hero, lives, hearts: hero.maxHearts, items }, lost: { id: hero.id, lives, food: hero.items.length - items.length } };
}

export function takeNap(hero) {
  const hearts = hero.hearts === 0 ? 0 : Math.min(hero.maxHearts, hero.hearts + NAP_HEARTS);
  return { ...hero, sleepy: 0, hearts };
}

// A new scene makes every cat sleepier, except one that has just slept.
export const tire = (hero, napped) => (isCat(hero) && !napped ? { ...hero, sleepy: Math.min(YAWNING, hero.sleepy + 1) } : hero);

// Once a scene at most, and only some are strange. null: no hairball this time.
export function rollHairball(heroes, chance) {
  const cats = heroes.filter((h) => isCat(h) && h.hearts > 0);
  if (!cats.length || Math.random() >= chance) return null;
  return { hero: cats[Math.floor(Math.random() * cats.length)].id, strange: Math.random() < 0.5 };
}
