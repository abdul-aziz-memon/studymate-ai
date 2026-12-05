# StudyMate AI

> A friendly study buddy for the “I read this paragraph three times and it still looks like ancient runes” moments.

StudyMate AI helps students explore tricky topics with clear, encouraging explanations. Ask a question or attach a study image. It includes a landing page, an AI chat, and a page about the people behind the project.

StudyMate is a static HTML, CSS, and vanilla JavaScript app. Chat, topic classification, and quiz generation connect directly from the browser to Ollama running locally at `http://localhost:11434`; no cloud AI key or serverless AI function is required.

## What it can do

- Explain study questions in a friendly, approachable style.
- Accept PNG, JPEG, and WebP images to ask about diagrams or written problems.
- Format responses with Markdown, code blocks, tables, and mathematical notation.
- Keep conversation history in this browser, preserving complete user/assistant pairs and up to 38 messages per chat.
- Write multi-line questions, cancel an in-flight chat response, and retry failed replies.
- Track newly covered study topics on the local dashboard.
- Provide sample questions to help start a study session.
- Generate interactive Smart Quizzes in chat or the Quiz tab, with saved progress for revision.
- Keep profile, chats, topics, quizzes, MCQ attempts, activity, and XP in browser IndexedDB, with JSON backup and restore.
- Earn XP for first-time topic completions, meaningful chat messages, active study time, and correct quiz answers; see your Rookie-to-Legendary rank and local leaderboard position.

AI can make mistakes, even when it sounds confident. Check important facts, calculations, and citations against your course materials.

## Pages

| Page | Purpose |
| --- | --- |
| [`index.html`](index.html) | Project introduction and links to the app. |
| [`chat.html`](chat.html) | Study chat, image attachment, formatted answers, and the Smart Quiz tab. |
| [`admin.html`](admin.html) | PIN-gated local Ollama model selection and AI test page. |
| [`login.html`](login.html) / [`signup.html`](signup.html) | Select or create a local profile name; no Firebase account is required. |
| [`account.html`](account.html) | Optional local display-name and grade setup. |
| [`dashboard.html`](dashboard.html) | Local activity, quiz totals, topics, rank, XP, and leaderboards. |
| [`quiz.html`](quiz.html) | Open and complete a locally saved Smart Quiz. |
| [`creators.html`](creators.html) | Information about the creator. |

## Run locally with Ollama

1. Install Ollama and start the Ollama app, or run `ollama serve`.
2. Download a local model, for example `ollama pull qwen2.5:7b`.
3. In a terminal at the project folder, run `npm start`. This uses Node's built-in HTTP server and does not install or download packages.
4. Open `http://127.0.0.1:4173/` in your browser, then open `admin.html`. Enter the current PIN (`3692`), refresh the model list, select an installed model, and save it. Use **Run AI test** to check for a `WORKING` response.
5. Confirm the chat header says **Ollama Ready**. Chat, topic suggestions, and quiz generation then run against the local Ollama API. Keep the terminal and Ollama running while you use the app; press **Ctrl+C** in the terminal to stop StudyMate.

The browser must be able to reach Ollama at `http://localhost:11434`. If the browser blocks requests because of CORS, set `OLLAMA_ORIGINS="*"` for Ollama and restart it. This allows requests from all origins, so only do this on a trusted device/network. Hosted copies of the static site still require Ollama on the same computer as the browser.

Always open Admin and Chat using the same exact site address: `http://127.0.0.1:4173`. Browsers isolate IndexedDB by origin, so `localhost` versus `127.0.0.1` or a different port creates a separate profile and model setting.

For offline use, install Ollama and download at least one model before disconnecting from the internet. StudyMate's chat, profile, and study data then run locally. The chat page currently loads KaTeX from a CDN, and the landing page uses a remote hero image; these optional assets will not load offline.

StudyMate creates the `StudyMateOfflineDB` IndexedDB database in the browser. Profile and progress, chat history, covered topics, and individual MCQ attempts stay on that device; Firebase Auth and Firestore are not used. If browser storage is unavailable or blocked, the app falls back to in-memory storage for the current page session. Use **Dashboard → Study data backup** to export or import a JSON backup. A new browser or device starts with a separate local profile unless you restore a backup there.

A newly covered topic awards 35 XP once, a meaningful chat message awards 2 XP with a 60-second cooldown and 20-XP daily cap, focused chat engagement awards 2 XP per active minute (60-minute daily cap), and a correct quiz answer awards 10 XP (250-XP daily cap). Ranks have five divisions per tier, progress from Rookie through Grandmaster, and reach Legendary at 3,000 XP. These client-calculated scores are not tamper-proof. Leaderboards are local to the current browser and are not shared across devices.

`package.json` is used only to build the committed stylesheets. Run `npm install` and `npm run build:css` to regenerate them after changing Tailwind classes or page styles.

## How local AI works

`js/local-ai.js` checks installed models through Ollama's `/api/tags`, streams chat from `/api/chat`, and requests structured JSON for topic classification and quizzes. The admin page saves the selected model and Ollama address with the local profile. `js/chat.js` streams replies directly into the chat and saves conversations locally; `js/quiz.js` validates and adapts generated questions for the existing quiz UI. `js/local-db.js` stores topics, chats, activity, MCQ attempts, and profile progress in IndexedDB (or its in-memory fallback).

### Privacy and usage

AI prompts, attached images, and quiz/topic requests are sent directly to the Ollama instance configured in Admin; the app does not send them to a cloud AI provider. Study data is stored in this browser's IndexedDB and is not uploaded to a database. The PIN is a convenience gate only, not real security: anyone who can inspect the static files can find or bypass it. Do not store secrets here. JSON backups contain local study data, so keep exported files private.

## Project structure

```text
studymate-ai/
├── index.html           # Landing page
├── chat.html            # Chat interface
├── admin.html           # PIN-gated local AI administration and model test
├── account.html         # Optional local profile setup
├── creators.html        # Creator information
├── firestore.rules      # Legacy Firebase rules (not used by the offline app)
├── tests/
│   ├── local-ai.test.mjs     # Ollama request, streaming, and JSON response tests
│   ├── quiz.test.mjs         # Generated quiz answer and option normalization tests
│   ├── local-db.test.mjs     # IndexedDB/fallback, backup, and XP persistence tests
│   └── rank-system.test.mjs  # XP rank boundary and progression tests
├── scripts/
│   └── serve-local.js        # Dependency-free local HTTP server
├── contribute.md        # Contribution guidelines
├── LICENSE              # Project license
├── css/
│   ├── homepage.bundle.css # Combined landing-page styles
│   ├── homepage.css     # Landing page styles
│   ├── chat.css         # Chat and answer styles
│   ├── admin.css        # Local AI admin page styles
│   ├── quiz.css         # Lazily loaded quiz widget and tab styles
│   ├── dashboard.css    # Dashboard, topic list, and activity-history styles
│   ├── creators.css     # Creators page styles
│   └── themes.css       # Shared theme styles and controls
└── js/
    ├── activity.js      # Local activity records and XP awards
    ├── local-ai.js      # Direct Ollama client and streaming/JSON helpers
    ├── admin.js         # PIN gate, model selection, and live AI test
    ├── local-db.js      # IndexedDB persistence, fallback, migration, and backups
    ├── rank-system.mjs  # Shared XP thresholds and rank calculation
    ├── user-profile.js  # Local display-name and optional grade profile
    ├── account.js       # Optional profile setup flow
    ├── chat.js          # Chat UI, streamed local answers, and topic classification
    ├── quiz.js          # Shared lazy-loaded quiz widget and local quiz vault
    ├── chat-settings.js # Local profile settings
    ├── chat-storage.js  # Legacy localStorage migration keys
    ├── dashboard.js     # Local activity and leaderboard dashboard
    ├── firebase.js      # Disabled compatibility exports
    ├── games.js         # Games and game activity tracking
    └── themes.js        # Shared page-control behavior
```

### Main implementation files

- **`js/local-ai.js`** checks Ollama availability and installed models, streams chat responses, and generates structured JSON directly from the selected local model.
- **`admin.html`** and **`js/admin.js`** provide the PIN-gated Ollama model selector and live response test.
- **`tests/local-ai.test.mjs`** covers NDJSON parsing, fenced JSON cleanup, and offline status handling; run it with `npm run test:ai`.
- **`tests/quiz.test.mjs`** verifies generated option labels are removed and the answer text determines the correct option; run it with `npm run test:quiz`.
- **`js/local-db.js`** stores profile, chat, topic, and MCQ data in IndexedDB, migrates existing browser data, and validates JSON backups.
- **`js/activity.js`** stores local topic labels, game results, chat counts/timing, and XP progress.
- **`js/rank-system.mjs`** calculates the tier, division, and progress from total XP; its unit tests run with `npm run test:rank`.
- **`tests/rank-system.test.mjs`** verifies rank boundaries, division progress, invalid XP handling, and Legendary progression.
- **`js/user-profile.js`** stores and validates the local display name and optional grade profile.
- **`login.html`**, **`signup.html`**, and **`js/auth.js`** select or create the local profile without waiting on Firebase Auth.
- **`js/dashboard.js`** renders local activity, rank, XP, and leaderboard summaries and provides backup controls.
- **`js/quiz.js`** provides the shared interactive quiz UI and stores the quiz vault and answer attempts locally.
- **`firestore.rules`** restricts activity, topic, and quiz access to each record's owning Firebase user.
- **`js/chat.js`** handles the browser chat, prompt buttons, image preparation, and response formatting.
- **`chat.html`** defines the chat form and message area.

## Technologies

- Ollama provides local AI inference; StudyMate AI is the product and site brand.
- HTML, CSS, and vanilla JavaScript
- Static file hosting
- Locally generated Tailwind CSS; KaTeX is loaded from a CDN on the chat page

## Contributing

Pull requests are welcome for review. Keep changes focused, check the affected pages and local Ollama integration, and never include credentials or other secrets. See [`contribute.md`](contribute.md).

## The creator behind the study buddy

Created by **AbdulAziz Memon**.

- Email: [xantrailstudio@gmail.com](mailto:xantrailstudio@gmail.com)
- Discord: `@abdul_aziz_memon`

See [`LICENSE`](LICENSE) for license details.
