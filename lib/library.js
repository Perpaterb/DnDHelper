// Everybody's characters, one file each. They live outside the campaigns, because they belong
// to the players and go from one adventure to the next.
import { isFood } from './cats.js';

// What a character keeps. Hearts, sleepiness and food stay behind with the campaign.
export function keeps({ hearts, sleepy, ...hero }) {
  return { ...hero, items: hero.items.filter((i) => !isFood(i)) };
}

// A character ready for an adventure: rested, with full hearts.
export function rested({ retired, ...character }) {
  return { ...character, hearts: character.maxHearts, ...(character.lives !== undefined && { sleepy: 0 }) };
}
