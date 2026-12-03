# Google Play listing (en-US), as entered in Play Console

Positioning (owner, 2026-10-09): an **advanced English game** for anyone, worldwide. CAT appears once, as the exam the questions are built on, never as the headline.

**App name** (30): CAT OS: Advanced English

**Short description** (80): Play your way to advanced English: word battles, rich reading, a living village

**Full description** (3.25.0; leaves Pro out until a payments profile exists and the products below can be created):

Think your English is good? Put it to the test in a village that grows every time you get better.

CAT OS turns advanced English into a game. Win quick word battles, read passages that stretch your mind, and collect letters full of strange, brilliant word stories.

⚔️ WORD BATTLES
One tap starts a 90 second tug of war against a Muddle, a bad habit of English. Right answers pull the rope.

🏡 A VILLAGE THAT GROWS WHEN YOU LEARN
Eight friends live here, each with a skill of their own. Answer well and your friend grows up. Nothing grows for time spent. It grows for learning.

🔍 SEE WHY YOU MISSED IT
Every answer is checked at once. Open the full explanation to see why your choice tempted you, why the right answer holds, and how each other option was built to trap you.

📚 WHAT YOU PRACTISE
• Reading comprehension: original passages on science, philosophy, economics, art and history, from gentle to very hard
• Para jumbles: rebuild the author's order
• Summaries: keep the point, not just the words
• Odd one out: spot the sentence that breaks the paragraph
• Sentence placement and paragraph completion
• Critical reasoning, vocabulary rounds and word families

✉️ SOMETHING NEW TO KEEP
Win, and a letter arrives with a curiosity about English: words with surprising pasts, people who became words, and more.

🎯 A MENTOR THAT NOTICES
CAT OS remembers the traps you fall for and brings back the right questions at the right time.

WHO IT IS FOR
Students, graduates, professionals and anyone who wants English that holds up when the text gets hard.

PREPARING FOR CAT VARC?
Questions are modelled on the famously hard verbal section of the CAT, the entrance exam for India's top business schools. Not taking the CAT? It is simply a rich, challenging English game.

FREE, WITH ONE KIND OF AD
The only ad is a short video you choose to watch to open full explanations. One video opens every explanation for 20 minutes. No banners. No pop-ups. The free app needs an internet connection.

YOUR PROGRESS, SAFE
Your village lives on your phone. Sign in with Google if you like, to save it to your account and bring it to a new phone.

CAT OS is an independent app. It is not affiliated with the IIMs or the Common Admission Test.

**Category:** Education · **Tags:** Education, Language education, Test preparation · **Contact:** voranakul1@gmail.com · **Website:** https://naaaakuu.github.io/CAT-OS/ · **Privacy policy:** https://naaaakuu.github.io/CAT-OS/privacy.html (account deletion: `#delete-account`)

**Video:** https://www.youtube.com/watch?v=roYo4BeISIc (16:9, 30 s, public on the owner's YouTube channel). Source: `../../video-v2/` (HyperFrames, outside the repo), file `../../play-upload/cat-os-video.mp4`.

**Pictures:** `feature.png` and `phone-01.jpg` to `phone-08.jpg` here, drawn from the real app by `tools/store/render.mjs` (`frame.html`, `feature.html`).

## Products (Monetize, Products)

| Product id | Type | Default price | Notes |
|---|---|---|---|
| `catos_pro_monthly` | Subscription, base plan `monthly`, auto-renewing, 1 month | ₹199 | "CAT OS Pro (1 month)" |
| `catos_pro_yearly` | Subscription, base plan `yearly`, auto-renewing, 1 year | ₹999 | "CAT OS Pro (1 year)" |
| `catos_pro_lifetime` | One-time product | ₹2,999 | "CAT OS Pro (Lifetime)" |

Set the INR price and let Play convert it for every other country (local rounding included); the Pro screen shows whatever Play charges, in the learner's currency. ₹999 a year is about ₹83 a month and saves 58% against twelve months of the monthly plan; lifetime is exactly three years of the yearly plan. Monthly and yearly are separate products, so `Billing.buy` refuses a second subscription from a subscriber.

## Play Console state (2026-12-03, 3.25.0)

3.25.0 is live in Production in all countries, with the short and full description above (managed publishing off).

Sent for review later on 2026-12-03: the eight phone screenshots (in order, `phone-01` to `phone-08`), the new feature graphic and the new video. They go live on their own once approved.

AI asset declaration: "Don't label assets", the owner's choice (2026-12-03). The village artwork was made with an image generator (`assets/art/village/generation-prompts.json`).

AdMob: the Google Play store is added to the CAT OS app and verified; AdMob's own review was still running (it said 2 to 3 days), with ads limited until it ends.

Analytics: custom dimensions `activity`, `result`, `plan` added; event data kept 14 months. The Firebase to Google Play link is not made.

Left: a payments profile before Pro can be sold.

## Play Console state (2026-10-14, 3.12.0)

App id 4976374917894694481, personal account Nakul Creations. Done: privacy policy URL, sign-in details (nothing restricted; sign-in is optional), ads (yes), content rating (IARC), target audience 18+, data safety (AdMob and Analytics data; account creation by OAuth with the deletion URL above; name, email, user IDs and in-app progress ("Other actions"): collected, not shared, optional, for app functionality and account management), advertising ID, category, tags, contact details, default store listing (3.12.0 text, video, icon, feature graphic, six screenshots), internal testers, closed-testing track "Alpha" targeting all 178 countries (no release on it yet). All of it sent for review on 2026-10-14. Production is locked until the closed test.

AdMob (2026-10-14): "CAT OS - GDPR consent" published, consent mode on for advertising and analytics, the app linked to the Firebase app (impression-level ad revenue left off: it is an account-wide setting). `app-ads.txt` is live at `https://naaaakuu.github.io/app-ads.txt` (public repo `naaaakuu/naaaakuu.github.io`).

Left for the owner:
1. Upload each AAB to internal testing (over the browser tool's 10 MB cap). `android/app/google-services.json` is on the build machine only.
2. Payments profile (Play Console, Settings, Payments profile: legal name, address, tax, bank), then the two products above.
3. Once the app is live, add the Play listing to the AdMob app (App settings, App store details).
4. Closed test with at least 12 testers for 14 days, then "Apply for production" and pick all countries.

## Ads

AdMob app `ca-app-pub-2797167472636000~2881643697`, one rewarded unit `ca-app-pub-2797167472636000/9244795501` ("Full explanation (rewarded)"). No other ad formats.
