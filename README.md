# federicospagnoli.com

Personal site of Federico Spagnoli. Built with [Astro](https://astro.build) and Tailwind CSS v4. Stella, the 3D penguin in Three.js, lives in Polaris.

## Changing the content

**All the text is in `src/data/site.ts`**: about, career, projects, hobbies and links.
To add a line, copy one `{ ... }` block. Empty fields are not shown; search for `TODO` to see what is missing.

```
src/
├── data/site.ts          ← content (edit this file)
├── pages/index.astro     ← page structure
├── lib/                  ← home.ts (scroll), star.ts and penguin.ts (Stella in 3D, only for Polaris)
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

## /labs/polaris

One exercise a day (push-ups, dips, pull-ups, pistol squats in rotation), +1 rep every time it comes back, plus a study clock and a calendar you write on. Private. The rest of the site stays static; only this page and `/api/consistency/*` run on the server.
The challenge and the streak rules are at the top of `src/lib/consistency/core.ts`.

**Locally:** `npm run dev`, open `/labs/polaris`, enter the code `polaris`. Data goes to `.data/2027.json` (ignored by git). `npm test` checks the rules.

**Calendar:** tap or drag on an empty slot and type. Drag to move, pull the bottom edge to resize (on a phone, hold first). Drop a to-do on the hours to give it a time. **Import** reads an `.ics` file; importing it twice does not duplicate anything.

Keep `.ics` exports out of the repository: `.gitignore` covers git, not files dragged onto github.com.

**On Vercel, once:**

1. **Storage → Create Database → Upstash for Redis**, and connect it to the project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` by itself.
2. In **Settings → Environment Variables** add `ACCESS_CODE`: the code that opens Polaris, at least 12 characters. Four random words are fine. Capitals and spaces don't matter.
3. Redeploy. Until both are there, the page stays closed.

Whoever has the code sees and edits the same calendar. To sign out every device, change `ACCESS_CODE` and redeploy.

**Reminders (optional):** select an entry with a time and press *Remind me*. To get them when Polaris is closed:

1. In the [Upstash console](https://console.upstash.com/qstash) open **QStash** and copy `QSTASH_TOKEN` into the Vercel environment variables. If your QStash is in the US region, also add `QSTASH_URL` = `https://qstash-us-east-1.upstash.io`. Redeploy.
2. On each device press *Remind me* once and allow notifications. A test notification arrives straight away. On iPhone, first use Share → Add to Home Screen and open Polaris from there.

QStash then calls `/api/consistency/tick` every 5 minutes (about 288 of the 1,000 free messages a day), so a reminder can be a few minutes off. Without `QSTASH_TOKEN`, reminders only work while Polaris is open.

**Your data:** changes are kept on the device until the server confirms them, so you can close the page or lose the connection. If two devices change the same entry, the last save wins. The server keeps one copy per day for a week (`/api/consistency/state?backups` while signed in). **Backup** downloads everything to a file; **Import** reads it back.
