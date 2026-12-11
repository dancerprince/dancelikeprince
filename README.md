# prasanthprince.supercx.in

A static Astro archive for **@dancelikeprince** and **dancerprince.wordpress.com**. Hang Time uses plain HTML, CSS, JavaScript and Web Audio; the browser synthesizes the effects without audio files.

The homepage showcases up to 12 projects; the timeline lists every imported entry. Drag, use the arrow keys, scroll horizontally on a trackpad, or use Shift + mouse wheel to move the strip. A focused strip also accepts the mouse wheel without Shift. Use `/?embed` to skip the introduction. Reduced-motion preferences disable automatic drift and text scrambling. Set the LinkedIn URL in `src/data/studio.json` when available. The paper, ink, accent and tile dimensions are in the `CUSTOMISE` block in `src/styles/studio.css`.

- **Agentic browser sync**: Playwright runs in GitHub Actions every 6 hours. It pulls new posts, live stories and highlights.
- **AI stories**: Gemini (free tier) turns each new post into a blog story. If the key is missing or rate-limited, it falls back to a template.
- **Hosting**: GitHub Pages with a GoDaddy CNAME, at no cost.

## Layout
| Path | Purpose |
|---|---|
| `scraper/wordpress.mjs` | One-off WordPress import of posts, pages and media into Markdown |
| `scraper/ig-login.mjs` | Local, one-time Instagram login that saves the browser session |
| `scraper/instagram.mjs` | CI scraper for the profile, posts, stories and highlights |
| `scraper/story-writer.mjs` | Gemini story generator that writes `src/content/posts/ig-*.md` |
| `data/seen.json` | IDs already processed |
| `data/new-posts.json` | Posts waiting for a story |
| `src/data/stories.json`, `src/data/profile.json` | Story groups and profile data used by the UI |
| `.github/workflows/sync.yml` | Cron job: scrape, write stories, commit, then deploy |
| `.github/workflows/deploy.yml` | Builds the site and publishes it to Pages |

## Setup (once)

```bash
npm install
# Use the Ego Lite agentic browser (Chromium-based) – point the scrapers at it:
export EGO_BROWSER_PATH="/path/to/ego-lite"          # launch it directly
# or start Ego Lite with --remote-debugging-port=9222 and:
# export EGO_CDP_URL=http://127.0.0.1:9222           # attach to your running Ego Lite
# (If neither is set, Playwright's Chromium is used as a fallback: npx playwright install chromium)

# 1. Archive WordPress before you shut it down (also export the WXR file from wp-admin as a backup)
npm run import:wp

# 2. Log in to Instagram in a real browser window. This creates data/ig-state.b64 (git-ignored).
npm run ig:login

npm run dev   # http://localhost:4321
```

### Instagram login requires a desktop

Run `npm run ig:login` from a terminal on a computer with a graphical desktop. Enter your credentials and complete any verification in the browser. Leave the window open until the terminal confirms the session was saved; there is no need to press Enter. The script loads `.env` for browser settings but does not read Instagram credentials from it. The headless workspace and GitHub Actions can run sync with the resulting `IG_STORAGE_STATE`; they do not perform the interactive login.

### GitHub
1. Use [`dancerprince/dancelikeprince`](https://github.com/dancerprince/dancelikeprince) as `origin`, and push the project to its `main` branch. Keep the existing repository history.
2. Go to **Settings → Secrets and variables → Actions** and add:
   - `IG_STORAGE_STATE`: the contents of `data/ig-state.b64`, generated only after a successful Instagram login. It contains browser session data, not your username and password. Base64 is not encryption; never share either state file.
   - `GEMINI_API_KEY`: a free key from https://aistudio.google.com/apikey

   Or upload the session directly from the project folder without printing it: `gh secret set IG_STORAGE_STATE --repo dancerprince/dancelikeprince < data/ig-state.b64`.

3. Go to **Settings → Pages** and set the source to **GitHub Actions**.
4. Go to **Actions → "Sync Instagram → Blog" → Run workflow** and set `max_pages` to `50` for the first full backfill. After that, the cron uses 3 pages.

### GoDaddy DNS for `prasanthprince.supercx.in`
1. Open GoDaddy, go to **My Products → supercx.in → DNS → Add New Record**.
2. Set **Type** to `CNAME`, **Name** to `prasanthprince`, **Value** to `dancerprince.github.io`, and **TTL** to 1 hour.
3. Go to GitHub **Settings → Pages → Custom domain** and enter `prasanthprince.supercx.in`, then save. When the DNS check passes, tick **Enforce HTTPS**. Propagation and the certificate can take up to an hour.
4. `public/CNAME` already contains the domain.

## Operating notes
- **Session expired or checkpoint**: the workflow logs a warning and exits cleanly. Run `npm run ig:login` again locally and update the `IG_STORAGE_STATE` secret.
- **GitHub runner IPs**: Instagram may block them. If runs keep getting blocked, run `npm run sync` on your own PC on a schedule and push the results.
- **Stories**: these expire after 24 hours, so only stories captured while live are archived. Highlights are archived in full.
- **Gemini limits**: at most `STORY_BATCH` posts are written per run, with about 4.5 s between calls. When rate-limited, the remaining posts stay pending for the next run.
- **Repo size**: images are resized to 1600px WebP. Keep the repo under about 1 GB, the GitHub Pages limit.
- **Credentials**: use a dedicated Instagram login, keep it limited to your own content, and never commit `data/ig-state.*`.
