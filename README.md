# Job Point

**Job Point finds jobs that fit your resume, helps you apply, and keeps track of every application in one place.**

You install it on your own computer, and it opens in your browser at `http://localhost:4317`. There is no website to sign up for and no account to make. Your resume, your jobs and your applications stay on your computer.

<img src="docs/images/4-home.png" width="720" alt="The Home page of Job Point with the best matches">

**In this manual**

1. [What Job Point does](#1-what-job-point-does)
2. [Which job boards you can connect](#2-which-job-boards-you-can-connect)
3. [What you need](#3-what-you-need)
4. [Install it](#4-install-it)
5. [Set it up](#5-set-it-up)
6. [Use it every day](#6-use-it-every-day)
7. [Update Job Point](#7-update-job-point)
8. [Add free AI (optional)](#8-add-free-ai-optional)
9. [If something does not work](#9-if-something-does-not-work)
10. [Your data](#10-your-data)
11. [For developers](#11-for-developers)

---

## 1. What Job Point does

Looking for a job means opening many job sites every day, seeing the same posts again, and forgetting where you applied. Job Point does the repeated work for you:

- **Collects jobs** from 12 job boards and 76 company career pages, about once an hour.
- **Scores every job** against your profile, and shows how the score is made.
- **Shows the newest good matches first**, and removes old jobs by itself.
- **Applies for you** on your connected boards, when you press the button for a job or turn on [auto-apply](#auto-apply).
- **Tailors your resume** to one job.
- **Tracks every application**: sent, interview, offer or closed.

---

## 2. Which job boards you can connect

### With your own account

You connect these through **Job Point Helper**, a small Chrome extension that comes with Job Point. It uses the account that you are signed in to in your own Chrome.

| Board | What it has | Finds jobs | Applies for you |
| --- | --- | :---: | :---: |
| **Naukri** | Jobs in every industry | ✅ | ✅ |
| **Foundit** | Jobs across India | ✅ | ✅ |
| **Instahyre** | Startups and technology | ✅ | ✅ |
| **Hirist** | Engineering and technology | ✅ | ✅ |
| **IIM Jobs** | Management and leadership | ✅ | ✅ |

Some jobs on these boards send you to the employer's own website. You fill in that form yourself.

### Without an account

These work as soon as you have added your resume or a job title.

| Board | What it has |
| --- | --- |
| **Himalayas** | Remote jobs in India, worldwide, in the US and in Dubai |
| **We Work Remotely** | Remote jobs and contracts |
| **Remote OK** | Remote tech jobs, most of them in the US |
| **Jobicy** | Remote jobs, sorted by country |
| **Real Work From Anywhere** | Jobs you can do from any country |
| **Hacker News** | Startups that are hiring this month |
| **Working Nomads** | A short, hand-picked list of remote jobs |

<details>
<summary><b>76 company career pages</b> (click to see them)</summary>

Adobe, Airwallex, Amazon, Anthropic, Anyscale, Atlan, Binance, Bolna, Bosch, Bureau, Capgemini, Celonis, Cognite, CRED, Databricks, Egen, Elastic, ElevenLabs, Ema, Experian, EY, Firstwork, Fivetran, Giga, GitLab, Glance, Glean, Groww, Guidewire, HackerRank, Harvey, HighRadius, InMobi, JumpCloud, Kong, Kraken, Level AI, Lyzr, Meesho, Mindtickle, MongoDB, Nagarro, Netskope, NICE, NielsenIQ, Notion, Novartis, NVIDIA, Observe.AI, Okta, OKX, OpenAI, Paytm, PubMatic, Razorpay, Rubrik, Salesforce, Sarvam, Scale AI, Sigmoid, SigNoz, Smallest AI, Smartsheet, Starburst, Stripe, Sumo Logic, Sutherland, Swiggy, Thomson Reuters, Together AI, TrueFoundry, Turing, Twilio, Western Digital, Zeta and Zscaler.

You can switch each one off, or add another company, under **More → Integrations**.

**To add a company that uses Workday,** choose **Workday** there and paste the address of its career page, such as `https://company.wd5.myworkdayjobs.com/Careers`. Workday answers only a few questions at a time, so Job Point reads these companies slowly, once an hour, and pauses for an hour when Workday asks it to. You apply for these jobs on the company's own page.

</details>

### As a link only

These sites do not let other apps collect their jobs. Job Point opens a search there for you, and you can add the jobs you applied to by hand.

LinkedIn, Indeed, Glassdoor, Wellfound, Cutshort, Y Combinator, Upwork, Freelancer, Contra, Toptal, Braintrust, micro1, Turing, Arc, Uplers and Crossover.

---

## 3. What you need

- **A computer.** Job Point was tested on a Mac. The commands below are the same on Windows and Linux, but nobody has tested it there yet.
- **[Google Chrome](https://www.google.com/chrome/)**
- **[Node.js](https://nodejs.org/) 24 or newer.** This runs Job Point.
- **[Git](https://git-scm.com/downloads)**. This downloads Job Point and its updates.
- **Your resume** as a PDF, Word (DOCX) or text file. A job title is enough to start.

To check Node.js, open **Terminal** (on Windows: **PowerShell**) and type `node -v`. It must show `v24` or a higher number.

---

## 4. Install it

You do this once. Open **Terminal** or **PowerShell** and run these commands one after another:

```sh
git clone https://github.com/manmathshanti/job-point.git
cd job-point
npm ci
npm run build
npm start
```

When you see `Job Point is running at http://localhost:4317`, open **http://localhost:4317** in Chrome.

**Keep that window open while you use Job Point.** Close it, or press `Ctrl + C` in it, to stop Job Point. Nothing is lost.

### Start it again later

```sh
cd job-point
npm start
```

On a Mac you can also double-click **Start Job Point.command** in the Job Point folder. It starts Job Point and opens the page for you.

---

## 5. Set it up

### Step 1: Add your resume

Press **Add your resume** and choose your file. Job Point fills in your profile from it. Check the details and save them.

No resume at hand? Press **I have no resume at hand** and enter the job title you want.

<img src="docs/images/1-first-page.png" width="640" alt="The first page with the Add your resume button">

Your first jobs now arrive from the boards that need no account. The first time takes about half a minute.

### Step 2: Add Job Point Helper to Chrome

The Helper is already in your Job Point folder, so there is nothing to download.

1. Open a new tab in Chrome, type `chrome://extensions` in the address bar and press Enter.
2. Switch on **Developer mode** at the top right.
3. Press **Load unpacked** at the top left.
4. Choose the folder **`extension`** inside your `job-point` folder.
5. Go back to **Boards** in Job Point. It notices the Helper by itself.

The **Boards** page shows the exact address of that folder, with a button to copy it:

<img src="docs/images/2-add-helper.png" width="640" alt="The card on the Boards page with the steps to add the Helper">

> Chrome may say that it cannot verify where the extension comes from. It says that about every extension that is not from the Chrome Web Store.

### Step 3: Connect your job boards

1. On **Boards**, press **Connect** next to a board that you use.
2. The first time, Chrome needs your permission for each board. Click the puzzle piece at the top right of Chrome, choose **Job Point Application Helper**, press **Connect** next to the board and then **Allow**.
3. Sign in to the board if it asks. The Helper does the rest.

<img src="docs/images/allow-board.png" width="420" alt="The Allow Naukri once dialog with its three steps">

When it worked, the board says **Connected**:

<img src="docs/images/3-boards.png" width="640" alt="The Boards page with five connected boards">

---

## 6. Use it every day

**Start Job Point and keep Chrome open.** The Helper then checks your boards about every hour. It cannot work while Job Point or Chrome is closed.

**See new jobs.** Your best matches are on **Home**, newest first. All of them are under **Jobs**. Press **Get new jobs** to look again at once.

**Understand the score.** Open a job and choose **How this score is made**. 75% and above is a strong match.

<img src="docs/images/5-job.png" width="640" alt="A job with its match score and the Apply for me button">

**Apply.** Open a job:

- **Apply for me:** the Helper opens that one job in your Chrome and applies with your account. If the form asks something that Job Point does not know, the question appears on **Home** and in **Applications**. Answer it there, and the Helper continues.
- **Apply on site:** the employer has their own form. Job Point opens it, and you fill it in yourself.

Job Point applies only to jobs for which you press the button, unless you turn on auto-apply.

### Auto-apply

Auto-apply sends applications by itself. It is **off** until you choose **Set up auto-apply** on **Home** and agree.

- It takes only jobs **posted in the last 48 hours**, remote ones first and then the newest. Jobs without a posting date are left out.
- It sends **at most 10 in 24 hours**, and leaves at least three minutes between them. You can choose fewer.
- A job needs a match of **75%** or more, one of your roles, and one of your cities or remote work. A job that lists less pay than you want is left out. Many jobs list no pay, and those are not left out.
- It answers employers only with your profile and with answers you gave before. Otherwise **nothing is sent**, and the question waits for you on **Home**.
- It leaves a board alone for a day when the board asks for a sign-in or fails twice.
- It works on your connected boards, while Job Point is open in Chrome.

> **Before you turn it on:** some job boards do not allow automatic applications and may limit or close your account. Read their rules, and check your profile first.

**Follow your applications.** **Applications** shows every job you applied to and what happens next. If you applied on a board yourself, press **Find jobs I applied to**. For any other website, use **Add one you sent**.

<img src="docs/images/6-applications.png" width="640" alt="The Applications page with one sent application">

> **Good to know:** **Sent** means that the board confirmed it. **Check if sent** means that Job Point is not sure yet. It looks again by itself, and it does not send the application a second time.

**Jobs disappear after 15 days.** Jobs that you saved or applied to always stay. You can change the number of days under **More → Account**.

---

## 7. Update Job Point

Stop Job Point, then run:

```sh
cd job-point
git pull
npm ci
npm run build
npm start
```

Your data and your connected boards stay. The Helper notices its new files and restarts by itself after a few minutes. Do not add it to Chrome a second time.

---

## 8. Add free AI (optional)

Job Point works without AI. With a model on your own computer it also sums up long job posts, reads your resume better, and drafts messages for you. This is free, and your resume goes to no AI service.

1. Install [Ollama](https://ollama.com/download) and start it.
2. Run this once. It downloads about 3.3 GB:

```sh
ollama pull qwen3-vl:4b-instruct
```

3. In Job Point, open **More → Integrations** and press **Check model**. It should say **Active**.

The model can also answer written questions in application forms. That needs one more setting, which is in [docs/TECHNICAL.md](docs/TECHNICAL.md#local-ai).

---

## 9. If something does not work

| What you see | What to do |
| --- | --- |
| `node: command not found`, or Node.js is older than 24 | Install the newest version from [nodejs.org](https://nodejs.org/) and open a new Terminal window |
| `address already in use` when you start | Job Point is already running. Open http://localhost:4317, or close the other window first |
| The page does not open | Job Point must be running. Start it with `npm start` and keep that window open |
| The page is empty or says `Not found` | Run `npm run build`, then `npm start` |
| Chrome does not accept the Helper folder | Choose the folder `extension` itself, the one that has `manifest.json` in it |
| Job Point does not notice the Helper | Use the address http://localhost:4317 and reload the page. Check in `chrome://extensions` that the Helper and **Developer mode** are switched on |
| You moved the Job Point folder | Chrome looks for the Helper in the old place. Add the `extension` folder again and connect your boards again |
| A board does not connect | Open that board in the same Chrome, sign in there, and press **Connect** again |
| No new jobs | Check the job titles under **Profile → Jobs you want**. Use simple titles such as "Marketing Manager" |

Do not change the port. The Helper looks for Job Point at port 4317.

---

## 10. Your data

- Everything is saved in the folder **`data`** inside your Job Point folder. To make a backup, stop Job Point and copy that folder.
- Only your own computer can open your Job Point.
- Job Point never sees your board passwords. They stay in your Chrome.
- Your resume goes to an employer only when you press the button to apply, or when auto-apply is on.
- Job Point reads the job boards and career pages above over the internet. It does not send your data to me or to a server of mine.
- Some job boards do not like automatic tools. Read their rules, and decide yourself which boards you connect.

**To remove Job Point,** stop it, remove the Helper in `chrome://extensions`, and delete the `job-point` folder. This also deletes your data.

---

## 11. For developers

How the code fits together, the settings and the tests are in [docs/TECHNICAL.md](docs/TECHNICAL.md).

---

Job Point is based on [Waypoint](https://github.com/Tanishh2203/waypoint-job-search) by Tanishh2203. Some hidden names in the code, such as the database file and the settings that start with `WAYPOINT_`, still use the old name.
