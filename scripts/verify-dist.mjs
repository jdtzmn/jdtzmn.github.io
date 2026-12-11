// Fails if anything from the dev-only lab reached the production build.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const failures = [];

if (!existsSync(dist)) {
  console.error('dist/ not found; run the build first.');
  process.exit(1);
}

if (existsSync(join(dist, 'lab')) || existsSync(join(dist, 'lab.html'))) {
  failures.push('a /lab route was emitted');
}

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

for (const file of walk(dist)) {
  if (/tweakpane/i.test(readFileSync(file, 'latin1'))) {
    failures.push(`${file} references tweakpane`);
  }
}

if (failures.length > 0) {
  console.error(
    `Lab leaked into the production build:\n- ${failures.join('\n- ')}`,
  );
  process.exit(1);
}
console.log('dist/ is free of lab code.');
