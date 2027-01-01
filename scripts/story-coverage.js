// Which user stories have an end-to-end test tagged with their ID?
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const stories = [...fs.readFileSync(path.join(root, 'docs/UserStories.md'), 'utf8').matchAll(/^## (US-\d+): (.+)$/gm)];
const dir = path.join(root, 'test/e2e');
const tests = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
let covered = 0;
for (const [, id, title] of stories) {
  const count = [...tests.matchAll(new RegExp(`^test\\('${id}:`, 'gm'))].length;
  if (count) covered++;
  console.log(`${count ? 'covered    ' : 'NOT covered'} ${id} ${title}`);
}
console.log(`${covered} of ${stories.length} stories have an end-to-end test`);
