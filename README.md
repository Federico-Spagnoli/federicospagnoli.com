# federicospagnoli.com

Personal site of Federico Spagnoli. Built with [Astro](https://astro.build) and Tailwind CSS v4. Stella is a 3D penguin in Three.js, with her own page.

## Changing the content

**All the text is in `src/data/site.ts`**: about, career, projects, hobbies and links.
To add a line, copy one `{ ... }` block. Empty fields are not shown; search for `TODO` to see what is missing.

```
src/
├── data/site.ts          ← content (edit this file)
├── pages/index.astro     ← page structure
├── lib/                  ← home.ts (scroll), star.ts and penguin.ts (Stella in 3D, only for Polaris and Stella)
├── layouts/Layout.astro  ← <head>
├── components/Socials.astro
├── lib/consistency/, components/consistency/, pages/labs/polaris/, pages/api/consistency/  ← private tracker
└── styles/global.css     ← colours, fonts
```

## Commands

```bash
npm install      # first time only
npm run dev      # http://localhost:4321
npm run build    # production build in /dist
```

## /traveler

*Traveler*, a finished novel in English (25 chapters), readable on the site. An independent, unofficial story inspired by Genshin Impact. One Markdown file per chapter in `src/libro/traveler/`: add a file and the contents page picks it up. The bookmark stays on the reader's device. The manuscript folder (`/Traveler/`) and the old notes (`libro/`) are full of spoilers and stay out of git.

## /labs/polaris and /labs/stella

Two separate private pages that share accounts and data. Everything else on the site is static; only these pages and `/api/consistency/*` run on the server.

- **Polaris** is a calendar for studying: blocks that time themselves, a full-screen focus view, three bullets a day.
- **Stella** is one challenge a day, alone or around a fire with up to three friends. *Classic* is one thing a day in turn (push-ups, dips, pull-ups, squats, minutes of free activity), one more every round; *Custom* is anything you write. The fire lights only when everyone has done theirs. If you have a challenge, Polaris shows it as one line. If you don't, Polaris never mentions it.

The rules (streaks, freezes, group) are in `src/lib/consistency/core.ts`, the penguins' lines in `src/data/stella-says.ts`, the clothes in `src/lib/consistency/looks.ts` and `src/lib/penguin.ts`, the night sky and snow in `src/lib/consistency/arctic.ts`.

**Projects on the home page:** the ones with an `image` in `src/data/site.ts` get a large card and a preview.

**Friends:** in Stella press *Invite* and send the link (it works for a week). Your friend writes a name and gets a personal code for their other devices. Everyone has their own calendar. Friends see only each other's name, penguin, streak and whether today is done. Two missed days a month are forgiven for the whole group; someone on a break does not count.

**Notifications in Stella:** a reminder 23 hours after your last Done, then once a day for a week, only while the day is still open (needs `QSTASH_TOKEN`). Tap a friend who hasn't finished to *Nudge* them, once a day.

**Locally:** `npm run dev`, open `/labs/polaris` or `/labs/stella`, enter the code `polaris`. Data goes to `.data/2027.json` (ignored by git). `npm test` checks the rules.

**Planning by writing:** press ⌘K (or tap the bar at the bottom) and write a sentence, in English or Italian. The blocks appear dashed on the week; Enter adds them, Esc drops them.

- `Statistics 6h by Friday`: hours to split into sessions of up to 90 minutes, between 8:00 and 21:00, in free slots, on the emptiest days first, at the hours you usually study.
- `Dentist tomorrow 15:30`, `Lecture thu 9-11`: one block.
- `Statistics exam 24 jan`: an exam. The countdown counts the hours of every block with "Statistics" in its name. Name blocks `Statistics: chapter 4` to group them by subject.

The rules are in `src/lib/consistency/planner.ts`.

**Calendar:** tap or drag on an empty slot and type. Drag to move, pull the bottom edge to resize (on a phone, hold first). Drop a to-do on the hours to give it a time. **Import** reads an `.ics` file; importing it twice does not duplicate anything.

Keep `.ics` exports out of the repository: `.gitignore` covers git, not files dragged onto github.com.

**On Vercel, once:**

1. **Storage → Create Database → Upstash for Redis**, and connect it to the project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` by itself.
2. In **Settings → Environment Variables** add `ACCESS_CODE`: your own code for both pages, at least 12 characters. Four random words are fine. Capitals and spaces don't matter.
3. **On Cloudflare**, set the DNS records of the site to *DNS only* (grey cloud). Vercel already protects and caches the site, and with the proxy on, every visitor looks like the same one: ten wrong codes from a stranger would lock you out for an hour.
4. Redeploy. Until both are there, both pages stay closed.

`ACCESS_CODE` is yours: whoever has it sees and edits your calendar, so invite friends from Stella instead of sharing it. To sign out every device, change `ACCESS_CODE` and redeploy.

**Reminders (optional):** select an entry with a time and press *Remind me*. To get them when Polaris is closed:

1. In the [Upstash console](https://console.upstash.com/qstash) open **QStash** and copy `QSTASH_TOKEN` into the Vercel environment variables. If your QStash is in the US region, also add `QSTASH_URL` = `https://qstash-us-east-1.upstash.io`. Redeploy.
2. On each device press *Remind me* once and allow notifications. A test notification arrives straight away. On iPhone, first use Share → Add to Home Screen and open Polaris from there.

QStash then calls `/api/consistency/tick` every 5 minutes (about 288 of the 1,000 free messages a day), so a reminder can be a few minutes off. Without `QSTASH_TOKEN`, reminders only work while Polaris is open.

**Your data:** changes are kept on the device until the server confirms them, so you can close the page or lose the connection. If two devices change the same entry, the last save wins. The server keeps one copy per day for a week (`/api/consistency/state?backups` while signed in). **Backup** downloads everything to a file; **Import** reads it back.
