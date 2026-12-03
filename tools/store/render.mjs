/**
 * render.mjs — the Google Play listing images, from the real app.
 *   node tools/store/render.mjs   → android/store/feature.png (1024x500)
 *                                   android/store/phone-NN.jpg (1080x1920)
 * Screens are the web build with a learner a week in (check-rendered-contrast SEED),
 * each under its headline (frame.html).
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchChrome, serveRepo, REPO_ROOT } from '../cdp-lite.mjs';
import { SEED } from '../check-rendered-contrast.mjs';

const OUT = join(REPO_ROOT, 'android', 'store');
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await serveRepo();

/* [route, what to do there, wait ms, colour, headline, line under it]; the first three sell the app. */
const SHOTS = [
  ['#/world', '', 7000, 'green', 'A village that grows when you learn', 'Advanced English, played as a game'],
  ['#/duel', '', 6000, 'paper', 'Win word battles in 90 seconds', 'Right answers pull the rope'],
  ['#/letters', `(async () => { for (let i = 0; i < 3; i++) { [...document.querySelectorAll('button, [role=button]')].find((e) => /seal|open|break/i.test(e.className + e.textContent + (e.getAttribute('aria-label') || '')))?.click(); await new Promise((r) => setTimeout(r, 1500)); } })()`, 5000, 'night', 'Collect the strange stories behind words', 'Win a duel, open a letter'],
  ['#/world', `[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Rooms')?.click()`, 5000, 'green', 'Eight friends, eight skills', 'Reading, vocabulary, logic and more'],
  ['#/rc/session/rc-0049', `document.querySelector('#begin')?.click()`, 5000, 'paper', 'Read passages that stretch your mind', 'Science, history, philosophy, art'],
  ['#/rc/review/rc-0001', `document.querySelectorAll('cat-explanation')[1]?.scrollIntoView({ block: 'start' })`, 5000, 'walnut', 'See exactly why an answer was wrong', 'Every trap, named and explained'],
  ['#/rc/mentor/rc-0001', '', 5000, 'green', 'Hard ideas, explained simply', 'A mentor for every passage'],
  ['#/world/place/reading-room', '', 6000, 'paper', 'Fill your library, shelf by shelf', 'Built on the CAT, India’s toughest English test'],
];

{
  const b = await launchChrome({ width: 1024, height: 500 });
  await b.open(server.url + 'tools/store/feature.html', 1500);
  const r = await b.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, 'feature.png'), Buffer.from(r.data, 'base64'));
  b.close();
  console.log('feature.png');
}

const b = await launchChrome({ width: 360, height: 700, dpr: 3 });
await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await b.open(server.url + 'index.html#/world', 1500);
await b.evaluate(SEED);
await b.evaluate(`localStorage.setItem('catos:hour', 'morning'); 1`);
// One real-shaped attempt (chosen options, duration_ms) so the review shows verdicts and traps.
await b.evaluate(`(async () => {
  const s = await import('/src/core/storage/indexeddb-adapter.js');
  const st = new s.IndexedDBAdapter(); await st.init();
  await st.put('sessions', { id: 'store-rc', passage_id: 'rc-0001', started_at: new Date(Date.now() - 500000).toISOString(), finished_at: new Date().toISOString(),
    duration_ms: 412000, stars: 2, score: { correct: 2, total: 4, accuracy: 0.5 },
    answers: ['A', 'C', 'B', 'D'].map((chosen, q) => ({ question_id: 'rc-0001-q' + (q + 1), chosen, time_ms: 60000 })) });
  return 1;
})()`);
const frame = await launchChrome({ width: 1080, height: 1920 });
let n = 0;
for (const [hash, js, ms, colour, headline, line] of SHOTS) {
  await b.open(server.url + 'index.html' + hash, ms);
  if (js) { await b.evaluate(js); await wait(2200); }
  await b.send('Page.bringToFront');
  await b.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const screen = (await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }, 60000)).data;
  await frame.open(server.url + 'tools/store/frame.html', 300);
  await frame.evaluate(`document.body.className = ${JSON.stringify(colour)};
    document.querySelector('h1').textContent = ${JSON.stringify(headline)};
    document.querySelector('p').textContent = ${JSON.stringify(line)};
    const img = document.querySelector('img'); img.src = 'data:image/jpeg;base64,${screen}'; img.decode()`);
  await wait(300);
  const r = await frame.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }, 60000);
  const name = `phone-${String(++n).padStart(2, '0')}.jpg`;
  writeFileSync(join(OUT, name), Buffer.from(r.data, 'base64'));
  console.log(name, hash);
}
frame.close();
b.close();
server.close();
