# StudyMate AI

> A friendly study buddy for the “I read this paragraph three times and it still looks like ancient runes” moments.

StudyMate AI helps students explore tricky topics with clear, encouraging explanations. Ask a question or attach a study image. It includes a landing page, an AI chat, and a page about the people behind the project.

**This project is deployed on Vercel.** The website is served as static files, and chat requests run through a Vercel serverless function. There is no local web server in this project.

## What it can do

- Explain study questions in a friendly, approachable style.
- Accept PNG, JPEG, and WebP images to ask about diagrams or written problems.
- Format responses with Markdown, code blocks, tables, and mathematical notation.
- Keep conversation history in this browser, preserving complete user/assistant pairs and up to 38 messages per chat.
- Write multi-line questions, cancel an in-flight chat response, and retry failed replies.
- Track newly covered study topics on signed-in users' dashboards.
- Provide sample questions to help start a study session.
- Generate interactive Smart Quizzes in chat or the Quiz tab, with saved progress for revision.
- Earn XP for first-time topic completions, meaningful chat messages, active study time, and correct quiz answers; see your Rookie-to-Legendary rank and leaderboard position.

AI can make mistakes, even when it sounds confident. Check important facts, calculations, and citations against your course materials.

## Pages

| Page | Purpose |
| --- | --- |
| [`index.html`](index.html) | Project introduction and links to the app. |
| [`chat.html`](chat.html) | Study chat, image attachment, formatted answers, and the Smart Quiz tab. |
| [`account.html`](account.html) | Required display-name and grade setup for signed-in users. |
| [`dashboard.html`](dashboard.html) | Personal activity, quiz totals, topics, and all-time leaderboards. |
| [`creators.html`](creators.html) | Information about the creator. |

## Deploy on Vercel

### 1. Import the repository

In Vercel, import the Git repository containing this project. Set the **Root Directory** to the folder containing `vercel.json` and `index.html`. Use the **Other** framework preset; this is a static HTML project with a Vercel Function, not a Node server.

The pages are static files; `package.json` is used only to build Tailwind CSS and assemble the landing-page stylesheet. Vercel serves `index.html` and the other static assets from the project root. The generated stylesheets are committed, so deployment does not require a build command.

To regenerate the Tailwind stylesheet after changing page markup or utility classes, install the development dependencies with `npm install` and run `npm run build:css`. This also rebuilds `css/homepage.bundle.css` from the Tailwind, theme, and homepage stylesheets used by the landing page. During development, `npm run watch:css` rebuilds the Tailwind stylesheet when source files change; run `npm run build:homepage-css` afterward to refresh the landing-page bundle. Commit the generated stylesheets with your changes.

### 2. Add the Groq API key to Vercel

In **Project → Settings → Environment Variables**, create:

| Name | Value |
| --- | --- |
| `GROQ_API_KEY` | Your Groq API key |

Select every environment you use, such as **Production**, **Preview**, and **Development**. Save the variable.

The function reads `process.env.GROQ_API_KEY` directly. It does not read `.env` files. This value must remain a server-side Vercel environment variable; never add it to HTML or browser JavaScript.

### Enable Firestore activity tracking

Create a Cloud Firestore database in the Firebase console and publish the rules in [`firestore.rules`](firestore.rules). The rules let signed-in users access only their own profile at `users/{userId}`, activity records under `users/{userId}/activity`, topic labels under `users/{userId}/topics`, and saved quizzes under `users/{userId}/quizzes`. Signed-in users can read the summary documents in `leaderboard` to see all-time rankings; each user can write only their own summary, which is refreshed when they open the dashboard. Activity records store game results and timing, plus chat message counts and timing; chat text and attached images are not included. Topic labels and quiz attempts with cumulative correct-answer scores are saved for signed-in users and shown on their dashboard. When an existing account first opens the dashboard, StudyMate backfills XP once from saved topics, quiz scores, and capped daily chat activity. XP is stored on the signed-in user's profile and included in the leaderboard summary. A newly covered topic awards 35 XP once, a meaningful chat message awards 2 XP with a 60-second cooldown and 20-XP daily cap, focused chat engagement awards 2 XP per active minute (60-minute daily cap), and a correct quiz answer awards 10 XP (250-XP daily cap). Ranks have five divisions per tier, progress from Rookie through Grandmaster, and reach Legendary at 3,000 XP. These client-calculated scores are not tamper-proof. Guest chats are not tracked.

### 3. Deploy the current commit

Push the changes to the Git branch connected to Vercel, then wait for a **new deployment of that commit** to finish. If you add or change an environment variable, redeploy afterward—existing deployments do not automatically receive updated variables.

### 4. Check the deployment

- Open the new deployment and verify the homepage loads.
- Open `/api/chat` in a browser. A `405` response saying “Use POST to send a chat message” is expected for a browser GET; it confirms Vercel routed the request to the function.
- Open `/api/topics` in a browser. A `405` response saying “Use POST to check a study topic” is expected for a browser GET.
- Open `/api/quiz` in a browser. A `405` response saying “Use POST to create a quiz” is expected for a browser GET.
- Try a question in the chat. If the function responds that `GROQ_API_KEY` is not configured, check that the variable was saved for that deployment’s environment and redeploy.

If you still see a message saying requests are only accepted from this computer, you are not receiving this version of the code. That response came from the removed local server. In Vercel, check **Deployments** and confirm the URL points to the latest deployment built from the commit containing `api/chat.js` and `vercel.json`. Also confirm the project’s Root Directory is correct and that the deployment succeeded.

## How chat works

1. `js/user-profile.js` loads the signed-in user's private display name and grade from Firestore; incomplete profiles are sent to `/account`.
2. `js/chat.js` sends the current conversation, optional study image, and profile context to `POST /api/chat`.
3. Vercel routes that request to `api/chat.js`.
4. `api/chat.js` checks the HTTP method and JSON body, then sends the chat request to `lib/chat-api.js`.
5. `lib/chat-api.js` validates messages and profile data, then sends the request to Groq with instructions to tailor explanations to the student's grade.
6. After a successful reply, `js/chat.js` starts a background topic check through `POST /api/topics` for signed-in users.
7. `api/topics.js` validates the request, and `lib/topic-api.js` asks Groq to match the conversation to an existing topic or return a new concise label.
8. `js/activity.js` saves only new topic labels and signed-in users' game/chat activity to their private Firestore records.
9. `js/activity.js` awards first-time topic XP transactionally and applies daily XP caps to chat, active study time, and correct quiz answers.
10. `js/quiz.js` loads on demand for the chat Quick Quiz action or Smart Quiz tab; both use `POST /api/quiz` and the same interactive quiz widget.
11. `lib/quiz-api.js` asks Groq for exactly five JSON questions and validates the response. Quizzes are saved in browser storage and, when signed in, `users/{userId}/quizzes` in Firestore.

The function accepts up to 40 messages, limits user messages to 4,000 characters and assistant history messages to 16,000 characters, and validates image uploads. Images are limited to 4 MB and supported formats are PNG, JPEG, and WebP. The function is configured for a maximum duration of 60 seconds, subject to the project’s Vercel plan limits.

### Privacy and usage

The deployed chat and topic-check endpoints are public. For signed-in users, chat requests include their display name and grade so Groq can personalize explanations; the grade is stored in the user's private Firestore profile and is not shown on leaderboards. Chat transcripts are saved in the current browser's local storage; they are not saved to Firestore. Each successful answer also triggers an additional Groq request in the background using up to six recent text messages and existing topic labels; image attachments are not included in this topic-check request. Only newly identified topic labels are saved to Firestore. Messages and attached images are sent to Groq to generate answers. Quiz topics, recent chat context for chat-generated quizzes, and grade context may also be sent to Groq. Generated questions, best scores, completed attempts, and cumulative correct-answer scores stay in browser storage and, for signed-in users, Firestore. Leaderboards show account display names and scores to signed-in users; scores are summaries computed in the browser from the user's activity records and are not tamper-proof. The **Delete account** option in chat settings removes the signed-in Firebase account and its Firestore profile, activity, topics, quizzes, and leaderboard entry, and clears chat transcripts and the local quiz vault from the current browser. It does not clear local chat history stored in other browsers or devices. Do not send passwords, sensitive personal information, or other private material. Check your Groq account’s usage limits and Vercel traffic controls to help prevent unexpected usage.

## Project structure

```text
studymate-ai/
├── index.html           # Landing page
├── chat.html            # Chat interface
├── account.html         # Required student profile setup
├── creators.html        # Creator information
├── api/
│   ├── chat.js          # Vercel serverless endpoint: POST /api/chat
│   ├── topics.js        # Background topic classification endpoint
│   └── quiz.js          # Smart Quiz generation endpoint
├── firestore.rules      # Firestore rules for private user activity
├── tests/
│   ├── topic-api.test.js      # Topic API validation and response tests
│   ├── quiz-api.test.js       # Quiz API validation and response tests
│   └── rank-system.test.mjs   # XP rank boundary and progression tests
├── lib/
│   ├── chat-api.js      # Chat validation and Groq request handling
│   ├── topic-api.js     # Topic validation and classification
│   └── quiz-api.js      # Quiz validation and Groq request handling
├── vercel.json          # Vercel Function configuration
├── contribute.md        # Contribution guidelines
├── LICENSE              # Project license
├── css/
│   ├── homepage.bundle.css # Combined landing-page styles
│   ├── homepage.css     # Landing page styles
│   ├── chat.css         # Chat and answer styles
│   ├── quiz.css         # Lazily loaded quiz widget and tab styles
│   ├── dashboard.css    # Dashboard, topic list, and activity-history styles
│   ├── creators.css     # Creators page styles
│   └── themes.css       # Shared theme styles and controls
└── js/
    ├── activity.js      # Firebase activity records and transactional XP awards
    ├── rank-system.mjs  # Shared XP thresholds and rank calculation
    ├── user-profile.js  # Private display-name and grade profile
    ├── account.js       # Required profile setup flow
    ├── chat.js          # Chat UI, image preparation, and background topic checks
    ├── quiz.js          # Shared lazy-loaded quiz widget and Firestore vault
    ├── chat-storage.js  # Shared browser chat-history storage key
    ├── dashboard.js     # Firebase-backed activity and leaderboard dashboard
    ├── firebase.js      # Shared Firebase Auth and Firestore setup
    ├── games.js         # Games and game activity tracking
    └── themes.js        # Shared page-control behavior
```

### Main implementation files

- **`api/chat.js`** is the Vercel Function. It accepts JSON `POST` requests at `/api/chat` and returns JSON responses.
- **`api/topics.js`** accepts background topic-classification requests for signed-in chat users.
- **`api/quiz.js`** accepts quiz-generation requests for the chat and Smart Quiz tab.
- **`lib/chat-api.js`** holds the chat validation, Groq API request, and upstream error handling shared by the function.
- **`lib/topic-api.js`** validates topic-check requests and asks Groq to identify or match a study topic.
- **`lib/quiz-api.js`** validates strict five-question JSON responses from Groq.
- **`js/activity.js`** stores signed-in users' topic labels, game results, and chat counts/timing in Firestore.
- **`js/rank-system.mjs`** calculates the tier, division, and progress from total XP; its unit tests run with `npm run test:rank`.
- **`tests/rank-system.test.mjs`** verifies rank boundaries, division progress, invalid XP handling, and Legendary progression.
- **`js/user-profile.js`** stores and validates each user's private display name and Grade 1–12 profile.
- **`account.html`** and **`js/account.js`** provide required profile setup for new accounts and existing accounts missing profile data.
- **`js/dashboard.js`** refreshes each signed-in user's all-time leaderboard summary and renders the games and topics rankings.
- **`js/quiz.js`** provides the shared interactive quiz UI and syncs the saved quiz vault to the signed-in user's Firestore collection.
- **`firestore.rules`** restricts activity, topic, and quiz access to each record's owning Firebase user.
- **`tests/topic-api.test.js`** covers topic request validation and model-response parsing; run it with `npm run test:topics`.
- **`tests/quiz-api.test.js`** covers quiz request validation and model-response parsing; run it with `npm run test:quiz`.
- **`vercel.json`** configures the chat function’s maximum duration.
- **`js/chat.js`** handles the browser chat, prompt buttons, image preparation, and response formatting.
- **`chat.html`** defines the chat form and message area.

## Technologies

- Groq provides the AI model API; StudyMate AI is the product and site brand.
- HTML, CSS, and vanilla JavaScript
- Vercel static hosting and Node.js Functions
- Locally generated Tailwind CSS; KaTeX is loaded from a CDN on the chat page

## Contributing

Pull requests are welcome for review. Keep changes focused, check the affected pages and Vercel Function in a deployment preview, and never include API keys or other secrets. See [`contribute.md`](contribute.md).

## The creator behind the study buddy

Created by **AbdulAziz Memon**.

- Email: [xantrailstudio@gmail.com](mailto:xantrailstudio@gmail.com)
- Discord: `@abdul_aziz_memon`

See [`LICENSE`](LICENSE) for license details.
