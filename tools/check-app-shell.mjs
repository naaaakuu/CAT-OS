/**
 * check-app-shell.mjs — the Android app's web side, driven in headless Chrome
 * with a stand-in for window.CatOSAndroid (android/ Bridge.java).
 *
 *   offline + free  → the net wall, which lifts when the network returns
 *   explanations    → locked behind one video; one video opens them all, and
 *                     the pass survives a reload
 *   Pro             → nothing locked, plays offline, prices come from "Play"
 *                     (monthly, yearly, lifetime; the yearly badge shows the saving)
 *   Intro           → the opening video: app only, covers the screen, Skip, ends on its own;
 *                     the village is not built under the film; the CAT OS title card is whole
 *                     under the curtain and goes only once the village is ready; a film that
 *                     errors lands on the title card; the ads SDK starts only after the reveal
 *   First visit     → Toffee's welcome: the invitation and Skip show, no em dash in a line,
 *                     Skip ends it, and tapping the Muddle opens the first duel
 *   Settings        → Pro card, Share (reaches the share sheet), privacy link
 *   Google account  → sign in saves this phone's village; leaving the app
 *                     sends only what changed; a second phone chooses, and
 *                     "bring back" restores the account's village; delete
 *   EEA/UK          → "Privacy choices" only where the law asks for it
 *   Analytics       → screen_view per route, login
 *   the web         → no bridge: nothing locked, no wall, no Pro card, no account
 *
 * Run: node tools/check-app-shell.mjs  (exits 1 on any failure)
 */

import { launchChrome, serveRepo, findChrome } from './cdp-lite.mjs';
import { SEED } from './check-rendered-contrast.mjs';

const FAKE = `(() => {
  if (!localStorage.getItem('catos:intro')) localStorage.setItem('catos:intro', 'off'); // the opening video has its own checks at the end
  const st = () => { try { return JSON.parse(localStorage.getItem('fake') || '{}'); } catch { return {}; } };
  const put = (v) => localStorage.setItem('fake', JSON.stringify(Object.assign(st(), v)));
  const answer = (id, v, ms = 60) => setTimeout(() => window.__catosNative(id, JSON.stringify(v)), ms);
  window.__events = [];
  window.CatOSAndroid = {
    logEvent: (n, p) => { window.__events.push([n, JSON.parse(p)]); },
    privacyOptionsRequired: () => st().eea === true,
    showPrivacyOptions: () => { window.__privacy = (window.__privacy || 0) + 1; },
    account: () => (st().account ? JSON.stringify(st().account) : ''),
    signIn: (id) => { put({ account: { uid: 'u1', email: 'learner@example.com', name: 'Learner' } }); answer(id, { ok: true }); },
    signOut: (id) => { put({ account: null }); answer(id, { ok: true }); },
    cloudSave: (id, json) => { localStorage.setItem('fakeCloud', json); put({ saves: (st().saves || 0) + 1 }); answer(id, { ok: true }); },
    cloudLoad: (id) => { const c = localStorage.getItem('fakeCloud'); answer(id, { ok: true, backup: c ? JSON.parse(c) : null }); },
    deleteAccount: (id) => { localStorage.removeItem('fakeCloud'); put({ account: null }); answer(id, { ok: true }); },
    isOnline: () => st().online !== false,
    isPro: () => st().pro === true,
    proPlan: () => (st().pro ? 'yearly' : ''),
    version: () => 'test',
    showRewarded: (id) => { window.__videos = (window.__videos || 0) + 1; answer(id, { rewarded: st().closeAd ? false : true, reason: st().closeAd ? 'closed' : undefined }); },
    products: (id) => answer(id, { products: [
      { id: 'catos_pro_monthly', price: '₹199.00', micros: 199000000, currency: 'INR', period: 'P1M' },
      { id: 'catos_pro_yearly', price: '₹999.00', micros: 999000000, currency: 'INR', period: 'P1Y' },
      { id: 'catos_pro_lifetime', price: '₹2,999.00', micros: 2999000000, currency: 'INR' } ] }),
    buy: (id) => answer(id, { pro: false, reason: 'cancelled' }),
    restore: (id) => answer(id, { pro: st().pro === true }),
    share: (t) => { window.__shared = t; },
    openExternal: (u) => { window.__opened = u; },
    saveFile: (id) => answer(id, { ok: true }),
    notificationsAllowed: () => st().notify === true,
    requestNotifications: (id) => { put({ notify: st().denyNotify ? false : true }); answer(id, { granted: !st().denyNotify }); },
    openNotificationSettings: () => { window.__notifySettings = (window.__notifySettings || 0) + 1; },
    scheduleReminders: (json) => { window.__plan = JSON.parse(json); put({ plans: (st().plans || 0) + 1 }); },
    cancelReminders: () => { window.__plan = []; put({ cancels: (st().cancels || 0) + 1 }); },
    settled: () => { window.__settled = (window.__settled || 0) + 1; window.__settledAt = performance.now(); },
    haptic: (k) => { (window.__haptics = window.__haptics || []).push(k); },
  };
})();`;

if (!findChrome()) { console.log('SKIPPED: no Chrome'); process.exit(0); }
const server = await serveRepo();
const b = await launchChrome({ width: 390, height: 844 });
const problems = [];
const check = (ok, what) => { console.log(`${ok ? '  ok ' : '  FAIL'} ${what}`); if (!ok) problems.push(what); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (expr, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await b.evaluate(expr).catch(() => false)) return true; await wait(150); } return false; };
const ready = `!!(window.__catosBooted && document.querySelector('#view')?.children.length && !document.querySelector('.route-waiting'))`;
const go = async (hash) => { await b.open(server.url + 'index.html' + hash, 500); await until(ready); await wait(900); };
const setFake = (v) => b.evaluate(`localStorage.setItem('fake', ${JSON.stringify(JSON.stringify(v))}); 1`);

try {
  // ---- The web: no bridge at all ----
  await b.open(server.url + 'index.html#/world', 500);
  await until(ready);
  await b.evaluate(SEED);
  await go('#/rc/review/rc-0001');
  check(await b.evaluate(`!document.querySelector('.why-lock__card') && !!document.querySelector('cat-explanation #working')`), 'web: explanations open, no lock');
  await go('#/settings');
  check(await b.evaluate(`![...document.querySelectorAll('h2')].some((h) => h.textContent === 'CAT OS Pro') && !!document.querySelector('#share-app')`), 'web: no Pro card, Share is there');
  check(await b.evaluate(`!document.querySelector('#account') && !document.querySelector('#privacy-choices')`), 'web: no Google account card, no privacy choices');
  check(await b.evaluate(`!document.documentElement.hasAttribute('data-intro')`), 'web: no intro video');

  // ---- The app ----
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE });
  await setFake({ online: false });
  await go('#/world');
  check(await b.evaluate(`!!document.querySelector('.net-wall') && document.getElementById('shell').inert === true`), 'app offline: the wall is up and the app underneath is inert');
  await setFake({ online: true });
  await b.evaluate(`window.dispatchEvent(new Event('online')); 1`);
  check(await until(`!document.querySelector('.net-wall') && document.getElementById('shell').inert === false`, 3000), 'app: the wall lifts when the network returns');

  await b.evaluate(`localStorage.removeItem('catos:why-until'); 1`);
  await go('#/rc/review/rc-0001');
  const locks = await b.evaluate(`document.querySelectorAll('cat-explanation .why-lock__card').length`);
  check(locks > 0 && await b.evaluate(`!document.querySelector('cat-explanation #working') && !!document.querySelector('cat-explanation .verdict')`), `app: ${locks} explanations locked, verdicts still shown`);
  check(await b.evaluate(`!!document.querySelector('.why-lock__pro[href="#/pro"]')`), 'app: the lock offers Pro');

  await setFake({ online: true, closeAd: true });
  await b.evaluate(`document.querySelector('[data-why-open]').click(); 1`);
  check(await until(`(document.querySelector('.why-lock__said')?.textContent || '').includes('did not finish')`, 3000), 'app: a video closed early leaves it locked and says so');
  check(await b.evaluate(`['video_lock', 'video_asked'].every((e) => window.__events.some(([n]) => n === e)) && window.__events.some(([n, p]) => n === 'video_result' && p.result === 'closed')`), 'analytics: the lock, the tap and a closed video are counted');

  await setFake({ online: true });
  await b.evaluate(`document.querySelector('[data-why-open]').click(); 1`);
  check(await until(`!document.querySelector('.why-lock__card') && document.querySelectorAll('cat-explanation #working').length === ${locks}`, 4000), 'app: one video opens every explanation on the screen');
  await go('#/rc/review/rc-0001');
  check(await b.evaluate(`!document.querySelector('.why-lock__card')`), 'app: the pass survives a reload');

  await b.evaluate(`localStorage.removeItem('catos:why-until'); 1`);
  await go('#/rc/mentor/rc-0001');
  check(await b.evaluate(`!!document.querySelector('.why-lock__card [data-why-open="explain:rc-0001"]')`), 'app: the passage page is locked with its own key');

  await setFake({ online: false, pro: true });
  await go('#/rc/review/rc-0001');
  check(await b.evaluate(`!document.querySelector('.net-wall') && !document.querySelector('.why-lock__card')`), 'Pro: plays offline, nothing locked');
  await setFake({ online: true, pro: false });
  await b.evaluate(`localStorage.removeItem('catos:why-until'); 1`);

  await go('#/settings');
  check(await b.evaluate(`[...document.querySelectorAll('h2')].some((h) => h.textContent === 'CAT OS Pro') && !document.querySelector('#offline-refresh')`), 'app settings: Pro card, no web-only Offline card');
  await b.evaluate(`document.querySelector('#share-app').click(); 1`);
  check(await until(`(window.__shared || '').includes('play.google.com/store/apps/details?id=com.nakulcreations.catos')`, 2000), 'app settings: Share sends the Play link');
  await b.evaluate(`document.querySelector('#privacy').click(); 1`);
  check(await b.evaluate(`(window.__opened || '').endsWith('/privacy.html')`), 'app settings: the privacy policy opens outside the app');

  // ---- Google account and the cloud save ----
  const fake = () => b.evaluate(`localStorage.getItem('fake')`).then((s) => JSON.parse(s || '{}'));
  const cloud = () => b.evaluate(`localStorage.getItem('fakeCloud')`).then((s) => JSON.parse(s || 'null'));
  const leave = `Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); 1`;
  const valley = `import('/src/core/storage/indexeddb-adapter.js').then(async (m) => { const s = new m.IndexedDBAdapter(); await s.init(); return (await s.get('settings', 'valley'))?.value?.name ?? null; })`;
  await b.evaluate(`['fakeCloud', 'catos:cloud-linked', 'catos:cloud-sig'].forEach((k) => localStorage.removeItem(k)); 1`);
  await go('#/settings');
  check(await b.evaluate(`!!document.querySelector('#acct-in') && !document.querySelector('#privacy-choices')`), 'app settings: Sign in with Google offered; no privacy choices outside the EEA');
  check(await b.evaluate(`window.__events.some(([n, p]) => n === 'screen_view' && p.screen_name === 'settings')`), 'analytics: a screen_view names the route');
  await b.evaluate(`document.querySelector('#acct-in').click(); 1`);
  check(await until(`!!document.querySelector('#acct-save') && JSON.parse(localStorage.getItem('fakeCloud') || '{}').format === 'cat-os-backup'`, 5000), 'sign in to an empty account: this phone\'s village is saved to it');
  check(await b.evaluate(`window.__events.some(([n, p]) => n === 'login' && p.method === 'Google')`), 'analytics: the sign-in is logged');
  const saved = (await fake()).saves;
  await b.evaluate(leave);
  await wait(800);
  check((await fake()).saves === saved, 'leaving the app with nothing new sends nothing');
  await b.evaluate(`import('/src/core/storage/indexeddb-adapter.js').then(async (m) => { const s = new m.IndexedDBAdapter(); await s.init(); await s.put('settings', { id: 'reading-size', value: 'l' }); return 1; })`);
  await b.evaluate(leave);
  check(await until(`JSON.parse(localStorage.getItem('fake')).saves === ${saved + 1}`, 3000), 'leaving the app after a change saves it');

  // A second phone: the account holds "Cloudvale", this phone holds Ashfield.
  const theirs = await cloud();
  theirs.stores.settings = theirs.stores.settings.map((r) => (r.id === 'valley' ? { ...r, value: { ...r.value, name: 'Cloudvale' } } : r));
  await b.evaluate(`localStorage.setItem('fakeCloud', ${JSON.stringify(JSON.stringify(theirs))}); localStorage.removeItem('catos:cloud-linked'); 1`);
  await b.evaluate(`document.querySelector('#acct-out').click(); 1`);
  check(await until(`!!document.querySelector('#acct-in')`, 3000), 'sign out: the sign-in button is back');
  await b.evaluate(`document.querySelector('#acct-in').click(); 1`);
  check(await until(`(document.querySelector('.gmenu__card')?.textContent || '').includes('Cloudvale')`, 5000), 'a phone with its own village is asked which to keep, and sees both');
  check((await cloud()).stores.settings.some((r) => r.value?.name === 'Cloudvale'), 'nothing is sent before the learner chooses');
  await b.evaluate(`document.querySelector('[data-do="restore"]').click(); 1`);
  await wait(1500);
  await until(ready);
  check(await b.evaluate(valley) === 'Cloudvale', '"Bring back the saved village" restores the account\'s village');

  await setFake({ online: true, eea: true, account: { uid: 'u1', email: 'learner@example.com', name: 'Learner' } });
  await go('#/settings');
  check(await b.evaluate(`!!document.querySelector('#acct-save')`), 'after a restore this phone saves to the account');
  await b.evaluate(`document.querySelector('#privacy-choices').click(); 1`);
  check(await b.evaluate(`window.__privacy === 1`), 'EEA/UK: Privacy choices reopens Google\'s consent form');
  await b.evaluate(`document.querySelector('#acct-delete').click(); 1`);
  await until(`!!document.querySelector('[data-do="delete"]')`, 2000);
  await b.evaluate(`document.querySelector('[data-do="delete"]').click(); 1`);
  check(await until(`!!document.querySelector('#acct-in') && !localStorage.getItem('fakeCloud') && !localStorage.getItem('catos:cloud-linked')`, 3000), 'delete account: the cloud save and the link are gone');
  check(await b.evaluate(valley) === 'Cloudvale', 'delete account: this phone keeps its village');
  await setFake({ online: true });

  await go('#/pro');
  check(await until(`document.querySelector('[data-price="catos_pro_yearly"]')?.textContent === '₹999.00 a year'`, 3000), 'Pro screen: the yearly price is Play\'s');
  check(await b.evaluate(`document.querySelector('[data-price="catos_pro_monthly"]')?.textContent === '₹199.00 a month'`), 'Pro screen: the monthly price is Play\'s');
  check(await b.evaluate(`document.querySelector('[data-price="catos_pro_lifetime"]')?.textContent === '₹2,999.00'`), 'Pro screen: the lifetime price is Play\'s');
  check(await b.evaluate(`document.querySelectorAll('[data-buy]').length === 3 && ![...document.querySelectorAll('[data-buy]')].some((el) => el.disabled)`), 'Pro screen: three plans, all on sale');
  check(await b.evaluate(`(document.querySelector('[data-per="catos_pro_yearly"]')?.textContent || '').includes('a month')`), 'Pro screen: the monthly equivalent is shown');
  check(await b.evaluate(`document.querySelector('[data-tag="catos_pro_yearly"]')?.textContent === 'Save 58%'`), 'Pro screen: the yearly badge shows what it saves against twelve months');
  check(await b.evaluate(`/renew automatically/i.test(document.querySelector('.pro__fine')?.textContent || '')`), 'Pro screen: the renewal terms are stated');
  check(await b.evaluate(`/no ads/i.test(document.querySelector('.pro__perks')?.textContent || '')`), 'Pro screen: "no ads" is the first thing Pro promises');

  await b.evaluate(`document.querySelector('[data-buy="catos_pro_yearly"]').click(); 1`);
  check(await until(`window.__events.some(([n, p]) => n === 'pro_buy_tap' && p.plan === 'catos_pro_yearly') && window.__events.some(([n, p]) => n === 'pro_buy_result' && p.result === 'cancelled')`, 3000), 'analytics: a Pro plan tap and its outcome are counted');

  // ---- A passage read to the end is counted ----
  await go('#/rc/session/rc-0001');
  // A new learner's shelf is locked: take the page's own offer of the first open book.
  await b.evaluate(`[...document.querySelectorAll('#view a, #view button')].find((e) => /Read Foundation book 1/.test(e.textContent))?.click(); 1`);
  await wait(800);
  await until(ready);
  for (let i = 0; i < 60 && !await b.evaluate(`!!document.querySelector('.result')`); i++) {
    await b.evaluate(`{ const q = (s) => document.querySelector(s); (q('#next') || q('#submit:not([disabled])') || q('#to-questions') || q('#begin'))?.click(); if (q('#submit:disabled')) q('cat-question-card button:not([disabled])')?.click(); } 1`);
    await wait(200);
  }
  check(await until(`window.__events.some(([n, p]) => n === 'activity_finish' && p.activity === 'rc')`, 3000), 'analytics: a finished passage is counted');

  // ---- Reminders: nothing without a yes, and the plan reaches the phone ----
  await b.evaluate(`localStorage.removeItem('catos:reminder-denied'); (async () => { const { IndexedDBAdapter } = await import('/src/core/storage/indexeddb-adapter.js'); const s = new IndexedDBAdapter(); await s.init(); const at = new Date(Date.now() - 3600e3).toISOString(); await s.put('learning', { id: 'duel-remind', kind: 'duel', module: 'duel', arena: 1, muddle: 'smudge', friend: 'toffee', started_at: at, finished_at: at, won: true, rope: 100, best_combo: 3, laurels: 30, letter: null, answers: [], score: { correct: 5, total: 6, accuracy: 0.83 }, stars: 2 }); return true; })()`);
  await go('#/world');
  await wait(800);
  check(await b.evaluate(`!window.__plan`), 'reminders: nothing is scheduled before the player says yes');
  await go('#/settings');
  check(await b.evaluate(`document.querySelector('#reminders')?.textContent.trim() === 'Turn on'`), 'reminders: Settings offers them, off by default');
  await b.evaluate(`document.querySelector('#reminders').click(); 1`);
  check(await until(`Array.isArray(window.__plan) && window.__plan.length >= 3`, 4000), 'reminders: saying yes sends the phone a plan');
  check(await b.evaluate(`window.__plan.every((n) => n.at > Date.now() && n.title && n.text && ['#/letters', '#/duel'].includes(n.route))`), 'reminders: every planned notification is in the future, worded, and leads somewhere');
  check(await until(`document.querySelector('#reminders')?.textContent.trim() === 'Turn off'`, 3000), 'reminders: the switch reads Turn off once on');
  await b.evaluate(`document.querySelector('#reminders').click(); 1`);
  check(await until(`Array.isArray(window.__plan) && window.__plan.length === 0 && document.querySelector('#reminders')?.textContent.trim() === 'Turn on'`, 3000), 'reminders: turning off clears everything planned');
  await b.evaluate(`localStorage.setItem('fake', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('fake') || '{}'), { denyNotify: true, notify: false }))); 1`);
  await go('#/settings');
  await b.evaluate(`document.querySelector('#reminders').click(); 1`);
  check(await until(`window.__notifySettings === 1`, 3000), 'reminders: a phone that says no is sent to its own settings, not nagged');
  await b.evaluate(`localStorage.setItem('fake', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('fake') || '{}'), { denyNotify: false }))); 1`);

  // ---- The opening video: only in the app, always skippable, never traps ----
  await b.evaluate(`localStorage.setItem('catos:intro', 'on'); 1`);
  // Not go(): the village now waits for the film, so "ready" would only come once the film is over.
  await b.open(server.url + 'index.html#/world', 300);
  await until(`!!document.querySelector('#intro .intro__skip')`, 4000);
  check(await b.evaluate(`document.documentElement.hasAttribute('data-intro') && !!document.querySelector('#intro video') && !!document.querySelector('#intro .intro__skip')`), 'intro: the video plays over the app, with a Skip button');
  check(await b.evaluate(`document.querySelector('#intro').getBoundingClientRect().height >= innerHeight`), 'intro: the curtain covers the whole screen');
  // 3.27.0: nothing heavy under the film (it froze for two seconds on a Galaxy A23), and the title card is already whole beneath it.
  check(await b.evaluate(`!document.querySelector('.cw-art')`), 'intro: the village is not built while the film plays');
  check(await b.evaluate(`document.documentElement.hasAttribute('data-title') && getComputedStyle(document.getElementById('title')).display !== 'none' && document.querySelector('#title .title-card__word')?.textContent === 'CAT OS'`), 'intro: the CAT OS title card is whole under the curtain');
  await b.evaluate(`document.querySelector('.intro__skip').click(); 1`);
  check(await until(`!document.documentElement.hasAttribute('data-intro') && !document.querySelector('#intro video')`, 2500), 'intro: Skip ends it and takes the video away');
  check(await b.evaluate(`!window.__settled`), 'ads: the SDK is not started while the opening is on screen');
  check(await until(`!document.documentElement.hasAttribute('data-title')`, 10000), 'intro: the title card goes by itself');
  check(await b.evaluate(`(() => { const m = window.__catosPerf?.marks || {}; return !!document.querySelector('.cw-art') && m['village-ready'] > 0 && m['village-ready'] <= m['revealed']; })()`), 'intro: the title card lifts only once the village is ready');
  check(await until(`window.__settled === 1`, 6000), 'ads: the SDK is started once, after the village shows');
  await b.open(server.url + 'index.html#/world', 300);
  await until(`!!document.querySelector('#intro video')`, 4000);
  await b.evaluate(`document.querySelector('#intro video').dispatchEvent(new Event('error')); 1`);
  check(await until(`!document.documentElement.hasAttribute('data-intro')`, 2500) && await b.evaluate(`document.documentElement.hasAttribute('data-title')`), 'intro: a film that fails lands on the CAT OS title card, not a blank screen');
  check(await until(`!document.documentElement.hasAttribute('data-title') && !!document.querySelector('.cw-art')`, 12000), 'intro: and the village follows');
  await go('#/world');
  check(await until(`!document.documentElement.hasAttribute('data-intro')`, 10000), 'intro: left alone it ends by itself');
  await b.evaluate(`localStorage.setItem('catos:intro', 'off'); 1`);
  await go('#/world');
  check(await b.evaluate(`!document.documentElement.hasAttribute('data-intro')`), 'intro: "off" keeps it away');
  // Less motion: no film at all, and a title card that does not move.
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await b.evaluate(`localStorage.setItem('catos:intro', 'on'); 1`);
  await b.open(server.url + 'index.html#/world', 300);
  check(await until(`document.documentElement.hasAttribute('data-reduced-motion') && !document.documentElement.hasAttribute('data-intro') && !document.querySelector('#intro video')`, 4000), 'reduced motion: no film');
  check(await b.evaluate(`!document.documentElement.hasAttribute('data-title') || getComputedStyle(document.querySelector('#title .title-card__lockup')).animationName === 'none'`), 'reduced motion: the title card does not move');
  check(await until(`!document.documentElement.hasAttribute('data-title') && !!document.querySelector('.cw-art')`, 12000), 'reduced motion: the village follows');
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await b.evaluate(`localStorage.setItem('catos:intro', 'off'); 1`);

  // ---- The first visit: Toffee's welcome leads straight into a working first duel ----
  await b.evaluate(`localStorage.setItem('catos:title', 'off'); 1`);
  await b.evaluate(`new Promise((r) => { const q = indexedDB.deleteDatabase('cat-os'); q.onsuccess = q.onerror = q.onblocked = () => r(1); })`);
  await b.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('catos:') && !['catos:intro', 'catos:title'].includes(k)).forEach((k) => localStorage.removeItem(k)); 1`);
  await go('#/world');
  check(await until(`!!document.querySelector('.cw-muddle.is-invited') && !!document.querySelector('.cw-invite') && !!document.querySelector('.cw-guide-skip:not([hidden])')`, 8000), 'first visit: the Muddle is ringed, "Tap" is shown, Skip is offered');
  check(await until(`!!document.querySelector('.cw-says')?.textContent.includes('I am Toffee')`, 6000), 'first visit: Toffee speaks first');
  check(await b.evaluate(`![...document.querySelectorAll('.cw-says, .cw-invite')].some((el) => /\u2014/.test(el.textContent))`), 'first visit: no em dash in what Toffee says');
  await b.evaluate(`document.querySelector('.cw-guide-skip').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('.cw-guide-skip').click(); 1`);
  check(await until(`!!document.querySelector('.cw-guide-skip[hidden]')`, 2000), 'first visit: Skip ends the welcome');
  // 3.27.1, measured on a phone: a will-change: transform valley is rastered at its own size (twice what is shown per side), the
  // tile memory ran out and patches of the map went blank; leaves without a layer were painted again every frame of a pan.
  check(await b.evaluate(`getComputedStyle(document.querySelector('.cw-map')).willChange === 'auto'`), 'village: at the full height the valley has no will-change (it is rastered at the size it is shown)');
  check(await b.evaluate(`getComputedStyle(document.querySelector('.cw-foliage')).willChange === 'transform'`), 'village: the corner leaves keep a layer of their own (a pan does not repaint them)');
  await b.evaluate(`document.querySelector('.cw-muddle').click(); 1`);
  check(await until(`location.hash.startsWith('#/duel') && !!document.querySelector('.dl-quit')`, 6000), 'first visit: tapping the Muddle opens the first duel');
  // A phone life.js saw struggling this session: the village built again after the duel starts light (no sun sweep pulling
  // the valley over its tile budget while the frame clock finds out again, 3.27.1).
  await b.evaluate(`sessionStorage.setItem('catos:lite-seen', '1'); 1`);
  await go('#/world');
  check(await until(`!!document.querySelector('.cw[data-lite]')`, 8000), 'village: back from a duel on a phone that struggled this session, it starts light');
  await b.evaluate(`sessionStorage.removeItem('catos:lite-seen'); 1`);
} catch (err) {
  problems.push(String(err?.stack || err));
  console.error(err);
} finally {
  b.close();
  server.close();
}

console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall good');
process.exit(problems.length ? 1 : 0);
