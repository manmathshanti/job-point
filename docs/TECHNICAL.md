# Job Point: technical notes

How to use Job Point is in the [README](../README.md). This file is for whoever changes or runs the code.

Job Point is a private job search workspace for one person on one computer. It collects jobs from five Indian job boards and about 70 public job lists and career pages, ranks them against your profile, and helps you apply from your own Chrome profile.

## How it fits together

| Part | Runs on | Does |
| --- | --- | --- |
| Interface (`src/`) | Your browser, at http://localhost:4317 | React 19 and Vite |
| Engine (`server/`) | Your computer, Node.js 24 or later | Express 5 API, matching, storage |
| Database | A SQLite file in `data/` | One workspace and the original résumé PDF |
| Job Point Helper (`extension/`) | Your Chrome profile | Reads boards you are signed in to and fills applications |

The engine listens on `127.0.0.1` only, so other computers cannot reach it. It has no sign-in: whoever uses this computer account can open it. Your board passwords and cookies stay in Chrome.

The Helper is fixed to port 4317 (`extension/manifest.json`, `waypoint-bridge.js`, `board-background.js`, `chrome-profile.js`, `self-update.js` and `popup.html`). It only has permission for this address, for Ollama on this computer and, once you allow it, for the five job boards.

The code also has parts for running Job Point on a server for several people (`WAYPOINT_CLOUD`). They are switched off here, and this version has no guide for them.

## Run it

```sh
npm ci
npm run build
npm start      # the built version
npm run dev    # while you change the code
```

Settings are optional. They are explained in `.env.example`.

## Connect and apply

### Use the Chrome profile you already sign in with

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose **Load unpacked** and select the folder `extension`.
3. Choose **Connect** next to a board, in Job Point or in the Helper's toolbar popup, and approve Chrome's site permission. After you sign in to the board, the Helper finishes linking it.
4. In **Jobs**, press **Get new jobs**. It checks your connected boards, the six remote boards and the company pages. The report shows, for each board, how many listings were read, how many are new and how many fit your profile. Jobicy allows one check an hour, so the report may name the next time instead.

**After an update** (`git pull`) the Helper notices its new version and restarts itself within a few minutes, as long as Developer mode stays on. Do not load a second copy: Chrome ties the connections to the folder.

The Helper checks connected boards about once an hour in temporary background tabs. It reads the recommendations page and searches for your target roles at your saved experience level, up to eight pages per board. A board can list far more jobs than those pages show. One sync adds at most 70 new listings, the most relevant first, and the next sync continues.

**Apply for me** opens the one posting you approved in a background tab, checks that the title matches, fills in facts from your profile and pauses for anything it cannot answer safely. Questions appear on **Home** and in **Applications**. An application counts as sent only when the board shows a confirmation for that job. Otherwise Job Point looks at the posting and the board’s own list again, at once, several times in the first ten minutes, and up to an hour later. Until that settles it, the application is marked **Check if sent** and is not sent again.

**Auto-apply** uses the same path without a press of the button. `shared/auto-apply.mjs` holds its rules and picks the next job. An open Job Point page (`src/main.jsx`) starts it, and `POST /applications/start` with `auto:true` checks the same rules again before it hands out an attempt. The setting is `settings.autoApply`, off by default. The AI model never writes answers for these applications.

**Jobs you applied to yourself** show up as well. The Helper reads each board's own list of applied jobs after every check and when you come back from a board. **Applications → Find jobs I applied to** does it at once. For an employer's own website nobody but you can tell, so Job Point asks whether you finished. **Add one you sent** records an application from any other site, such as LinkedIn.

### Where jobs come from

- **Your boards:** Naukri, Foundit, Instahyre, Hirist and IIM Jobs, through the Helper.
- **Remote and freelance boards, without a sign-in:** [Himalayas](https://himalayas.app/), [We Work Remotely](https://weworkremotely.com/), [Remote OK](https://remoteok.com/), [Jobicy](https://jobicy.com/), [Real Work From Anywhere](https://www.realworkfromanywhere.com/), [Working Nomads](https://www.workingnomads.com/) and the monthly hiring thread on Hacker News. These boards let other apps read their lists. Every job names its board and links to the posting there. Each board has its own card on **Boards**, where you can switch it off.
- **Company career pages:** 76 employers on Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Workday and their own sites. **More → Integrations** switches them on or off. Every employer has a career site of its own on Workday, and all of them share one limit. `server/workday.mjs` therefore asks one question at a time with 2.5 seconds in between, reads each site once an hour, and leaves all of them alone for an hour after an answer of 429.
- **By link only:** LinkedIn, Indeed, Glassdoor, Wellfound, Cutshort, Y Combinator, Upwork, Freelancer, Contra, Toptal, Braintrust, micro1, Turing, Arc, Uplers, Crossover, Naukrigulf, Bayt and GulfTalent. **Boards → Search these too** opens them, filled in with your roles where the site allows it.

### Worldwide, US, Gulf and freelance jobs

**Jobs** has a tab for each kind. **Worldwide** shows remote jobs that are open to people in India. **US remote** shows remote jobs meant for people in the US. **Dubai & Gulf** shows remote jobs meant for people in the UAE and its neighbours; office jobs in Dubai are only behind the links on that tab. **Freelance** shows contract, freelance and temporary work. Jobs from other countries are left out.

A US-only job never counts as a strong match, because many of these employers need somebody who lives there. It scores at most 69%, and at most 49% when the posting asks for the right to work in the US. Jobs that need US citizenship or a security clearance are left out. A Gulf-only job has the same limits, and jobs only for citizens of the Gulf states are left out. Two switches on **Boards** turn US and Gulf jobs off. Auto-apply never applies to either kind.

### How the match score works

Open a job and choose **How this score is made** to see the points for role, skills, location, work mode and recency, and what was taken off for seniority or missing experience. 75% and above counts as a strong match. A job that asks for at least two more years than your profile lists cannot score above 74%. A senior or lead role that doesn’t state its years is capped the same way while you have under three years. Internships are left out of **For you** once you have a year of work, unless one of your target roles is an internship.

## Local AI

Job Point finds **Ollama** by itself and uses the first of these models that you have installed: `qwen3-vl:4b-instruct`, `qwen3-vl:8b-instruct`, `llama3.1:8b` or `qwen2.5:1.5b`. It sums up jobs, reads resumes and drafts messages.

The Helper can also use it for written questions in application forms. Ollama only answers extensions on its allowed list, so add `chrome-extension://<the Helper’s ID>` to `OLLAMA_ORIGINS` and restart Ollama. The ID is on the Helper’s card in `chrome://extensions`.

On a Mac, Job Point also detects **Qwen3.5-4B 4-bit via Apple MLX**. Start it with **Start Local AI.command** or run the script from a terminal. It needs Apple Silicon and `uv`, and downloads model weights on the first run. If MLX is offline, Job Point checks for the configured local Ollama model. Job ranking and resume preparation also have deterministic local fallbacks.

Open **More → Integrations → Check model** to see the active model. To choose another compatible endpoint, copy `.env.example` to `.env` and set `WAYPOINT_MODEL_URL`, `WAYPOINT_MODEL`, and the optional `WAYPOINT_MODEL_KEY`, then restart. Use a loopback model URL for on-device inference.

## Tools and optional services

- **Jobs and matching.** **For you**, **Worldwide**, **US remote** and **Freelance** start with the newest jobs that score 60 or more against your profile. Jobs without a posting date follow, and the less close ones come last under their own heading. **Best match first** stays a choice. Filter by location, role, experience, and posting windows from one hour to eight days. Date-only listings stay out of the hourly windows. Unverified dates stay out of the fresh feed. The job detail shows the original link, source, profile alignment, and gaps. Add live public employer boards or authorized RSS, Atom or JSON feeds in Integrations. Jobs also supports CSV import. Connected mailbox alerts can supply direct job links for review and import.
- **Resume studio.** Import a PDF, DOCX, TXT or Markdown master resume from Profile. Create role-specific versions, check ATS keyword and formatting heuristics, review edits, and download a PDF.
- **Recruiter inbox.** Connect Gmail or Outlook with a registered OAuth app, or use a dedicated TLS IMAP and SMTP mailbox. Recruiter replies are linked to applications where identifiable. Inbox also supports manually logged messages.
- **Referrals and outreach.** Add contacts manually or by CSV, or configure the optional public search and work-email providers listed in `.env.example`. Job Point can draft referral requests and editable sequences. Review drafts before sending from your connected mailbox. Reply, bounce, and opt-out detection stops follow-ups.
- **WhatsApp.** An optional official Cloud API sender can deliver a job digest and activity. With the signed webhook and approved account configured, replies can add a role to the review queue or save an answer to an existing screening question. Provider charges may apply. The dedicated webhook listener can be forwarded separately from the private workspace.
- **Workflows.** Use the step list or visual canvas, add conditions, schedule a run locally, and replay the recorded steps. Workflows prepare drafts and queue applications. Browser submission requires approval of the specific roles.

Provider references are available in the [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Ashby public posting API](https://developers.ashbyhq.com/docs/public-job-posting-api), [Google OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server), [Microsoft Graph mail docs](https://learn.microsoft.com/en-us/graph/api/user-sendmail), and [Meta WhatsApp pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).

## Tests

```sh
npm test                # one after another
npm run test:parallel   # the same tests in three isolated groups
npm run build
```

Tests use their own in-memory workspace, never your `data/` folder, and never apply to a real job. Board pages are fixtures copied from the structure of the live sites. Some tests load the real Helper in Chromium and are skipped if no Chromium build is installed (`npx playwright install chromium`). `tests/local-boards.spec.mjs` goes from the first visit to a sent application, with stand-ins for the five boards.

Fixtures cannot prove that a live board still looks the same, or that an employer accepted an application. Check those with a signed-in refresh, and with a job you really want to apply for.
