# Cafinetyar

Persian (RTL) website with step-by-step guides to Iranian government and online services, run by a service office in Bandar Abbas. Static [Astro](https://astro.build) site, plus a local admin dashboard for editing content without code.

**Status:** 0.33.1, not yet published. 140 guides are still drafts awaiting review. Laws and articles are switched off.

## Features
- Guides with visual steps, video, FAQ, quality labels and share cards
- Static output for GitHub Pages: sitemap, JSON-LD, `llms.txt`, search
- Local dashboard: content editing, screenshots with blur and marks, review stages, undo, sending changes to GitHub, optional AI help

## Requirements
- Node.js 20.9 or newer
- Optional: ffmpeg (images from video), Chromium via Playwright (automatic screenshots)

## Quick start
```bash
npm install
npm run dev         # website preview
npm run dashboard   # dashboard at http://localhost:4399
```
On Windows you can double-click `Start-Dashboard.bat`; on macOS/Linux run `start-dashboard.command`.

## Commands
| Command | Purpose |
|---|---|
| `npm run validate` | Check content files |
| `npm run build` / `npm run preview` | Build and preview the site |
| `npm run preflight` | Checks before publishing |
| `npm run features -- on laws` | Show a hidden section (`off` to hide) |
| `npm run dashboard:test` | Dashboard tests |

All commands (Persian): [docs/COMMANDS.md](docs/COMMANDS.md).

## Structure
```
src/          site: content/ pages/ _parked/ components/ layouts/ plugins/ styles/ data/
public/       static files
dashboard/    local admin app: core/ ui/ adapters/ test/
scripts/      build, check and content tools
scraper/      content import and rewrite
tools/        screenshot targets, command list, legacy guide studio
docs/         documentation (Persian)
.github/      deployment workflow
```

## Deployment
A push to `main` runs `.github/workflows/`: validate, build, SEO check, review, then GitHub Pages. It also rebuilds nightly. See [PUBLISH-GUIDE](docs/PUBLISH-GUIDE.md).

## Documentation
| Topic | Documents |
|---|---|
| Project status and plan | [PROJECT.md](PROJECT.md), [CHANGELOG.md](CHANGELOG.md), [NEW-CHAT](docs/NEW-CHAT.md) |
| Dashboard | [User guide](docs/DASHBOARD-GUIDE.md), [Test checklist](docs/DASHBOARD-TEST-CHECKLIST.md), [Technical notes](dashboard/README.md) |
| Publishing | [PUBLISH-GUIDE](docs/PUBLISH-GUIDE.md), [GITHUB-SEND-GUIDE](docs/GITHUB-SEND-GUIDE.md) |
| Writing and review | [VOICE-GUIDE](docs/VOICE-GUIDE.md), [ARTICLE-TEMPLATE](docs/ARTICLE-TEMPLATE.md), [REVIEW-TRACKER](docs/REVIEW-TRACKER.md), [AI-REWRITE-PROMPT](docs/AI-REWRITE-PROMPT.md), [READER-SIMULATION-PROMPT](docs/READER-SIMULATION-PROMPT.md) |
| Content sources | [CONTENT-PIPELINE](docs/CONTENT-PIPELINE.md), [LAWS-GUIDE](docs/LAWS-GUIDE.md), [PORTALS](docs/PORTALS.md) |
| Site and growth | [ARCHITECTURE](docs/ARCHITECTURE.md), [Local SEO and AI](docs/local-seo-ai-guide.md), [Print services draft](docs/PRINT-OFFICE-SERVICES-DRAFT.md), [Agent API](docs/AGENT-API.md) |

## Security
Never commit or share `dashboard/.data/` or `.env`. Git ignores them, but a zip of the project folder can still contain them.
