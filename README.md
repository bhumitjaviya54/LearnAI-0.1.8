# LearnAI 0.1.9

LearnAI is a PDF study workspace with a React frontend, an Express API and MongoDB storage. Google Gemini powers chat, summaries, concept explanations, flashcards and quiz creation. Grading, document reading and progress tracking run without an AI request.

For public hosting, follow [Deploy on Vercel and Render](DEPLOY.md). Version 0.1.9 verifies new email addresses, sends password change alerts and retries startup when the server is waking up. Read [the upgrade checklist](UPGRADE.md) before enabling registration.

## Install or update on Windows

1. Install [Node.js 24](https://nodejs.org/). Stop any older LearnAI processes with Ctrl+C. Keep a backup of your previous folder and database.
2. Extract this complete release into a fresh folder. Open the folder containing this README in VS Code. From its terminal run `npm run setup`. This installs both packages from their lockfiles and creates missing environment files. It preserves any existing environment files.
3. In `backend/.env`, set `MONGO_URI` to your **LearnAI** connection string, including its database name. To keep existing accounts, PDFs, notes, quiz scores and chats, use the same database as before. Setup generates a random `JWT_SECRET`. Keep the old private secret only if you want existing sessions to remain valid. A fresh secret requires users to sign in again.
4. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey). Set `GEMINI_API_KEY` in **backend/.env** and save it. Leave the default `GEMINI_MODEL=gemini-3.5-flash-lite` unless your project requires another supported Gemini text model with structured output. Remove obsolete AI settings from any existing deployment. Keep credentials out of frontend code, Git and screenshots.
5. Configure Google and email using the steps below. Run `npm run check:gemini` to test a sample question and citation without connecting to MongoDB. This optional check sends a short request to Google and may consume quota. No student documents are used.
6. Run `npm start` and open [localhost on port 5000](http://localhost:5000). The combined launcher builds on first use and checks the frontend files on subsequent starts. Restart after changes to code or server configuration.

For development, use `npm run dev` instead. Open [localhost on port 5173](http://localhost:5173). Keep the default local `CLIENT_URL` and use localhost consistently. Run one mode at a time.

## Upgrading an existing installation

Keep your current database and backend configuration. All existing accounts remain registered, including any created automatically by the previous Google sign-in flow. An older Google-only user can set a LearnAI password through **Forgot password?**. To check first-time sign-in, use a Google address that has never been used with this database. Sign-in should ask you to register without creating an account.

## Continue with Google

1. In [Google Cloud clients](https://console.cloud.google.com/auth/clients), select a project for LearnAI. Complete the Google Auth Platform branding and audience setup if prompted. If using a test audience, add the accounts you want to test.
2. Create an OAuth client of type **Web application**. Add `http://localhost:5000` and `http://localhost:5173` under **Authorized JavaScript origins**. For hosting, also add the exact public frontend origin, including HTTPS. Do not include a route or trailing slash.
3. In `backend/.env`, set `GOOGLE_CLIENT_ID` to the Web client ID ending in `.apps.googleusercontent.com`. The Google Identity Services popup uses a callback in the browser. No client secret or redirect URI is required for this flow. The Gemini key remains separate.
4. Restart the server. Sign-in only opens existing accounts. New users must select **Create an account**. They can enter their details manually or choose **Continue with Google** on the registration page to fill in their name and verified email. For manual registration, click **Send code** and enter the 8 digits delivered to that address. In both cases they must choose and confirm a LearnAI password, then select **Create account**. This step opens their workspace.
5. On later visits, enter the registered email and LearnAI password or use the linked Google account. To link Google to an existing email-only account, choose **Continue with Google** on the sign-in page and confirm the current LearnAI password once. Use **Forgot password?** if necessary.
6. The header and Profile page use the picture supplied by Google when available and fall back to initials. To replace it, use **Profile → Replace profile picture → Save changes**. Uploaded photos take priority across sign-ins. A Google-linked email is read-only. Changing the login email on an email-only account requires the current password.

The server verifies the ID token signature, audience, issuer, expiration and browser nonce. It checks for a verified email before creating or linking an account. The browser loads Google's button only on the login and registration screens. If the popup fails, check the exact origin in Google Cloud and ensure the browser allows Google Identity Services and popups. Refresh the sign-in page if the challenge expires.

## Password reset by email

For Brevo on Render Free, set `MAIL_PROVIDER=brevo`, `BREVO_API_KEY` and `BREVO_FROM` in the backend environment. See [DEPLOY.md](DEPLOY.md) for the key permissions, sender verification and testing instructions.

For Resend, select `MAIL_PROVIDER=resend` and supply `RESEND_API_KEY` and `RESEND_FROM` on the backend. For the sender use a plain email on a domain verified with Resend. See [the deployment guide](DEPLOY.md). Keep link tracking disabled for reset links. In development the test sender can send only to the Resend account owner.

For local SMTP, choose `MAIL_PROVIDER=smtp`. Use [START-HERE.txt](START-HERE.txt) for the Gmail example. Set all five SMTP values in `backend/.env`. Use an SMTP provider that authorizes your sender address. Port 587 requires STARTTLS and port 465 uses TLS on connection. Gmail app passwords require [2-Step Verification and an eligible account](https://support.google.com/accounts/answer/185833). Use a new app password for this project. Keep all mail credentials on the server.

The default `MAIL_PROVIDER=auto` uses Resend if either Resend setting is supplied, then checks SMTP credentials, then Brevo fields. Explicitly set MAIL_PROVIDER for deployment. A failed send never switches providers. Run `npm run check:mail` from the root. It checks Brevo or Resend configuration locally or verifies the SMTP connection and credentials. It sends no email and cannot confirm API access or inbox delivery. Restart the app after changes. To check actual delivery, choose **Forgot password?** on the sign-in screen, enter your registered email, and open the newest link in the inbox. Google-only accounts can also request a password link from Profile. This sets a LearnAI password and leaves the Google account password untouched.

- Reset links can be used once and expire in 15 minutes. The database stores a digest of the token. The token travels in the URL fragment and is removed from the browser address bar. If you refresh the reset page, reopen the original email link.
- The app gives the same response for known and unknown addresses. Wait at least one minute between requests. A new link replaces the previous one. A password change or successful reset cancels existing reset links. A successful reset signs out existing sessions.
- If email is missing, check spam, the server terminal and your provider's sender rules. Keep the backend running while it delivers mail. An SMTP login check alone cannot confirm delivery.
- Links use the configured frontend origin. Open localhost links on the computer running LearnAI. When hosting, set `CLIENT_URL` to the public HTTPS frontend origin and add that origin to the Google client. Configure `GOOGLE_CLIENT_ID` and mail settings on the backend host.
- If these optional settings are missing, existing password sign-in still works. Setup preserves existing .env files, so add missing fields from `backend/.env.example` manually.

### Database setup

LearnAI uses transactions. Use Atlas or a local MongoDB replica set. For Atlas, create a database user with read and write access to the LearnAI database. In Network Access, allow the public IP of the machine running the API. In Connect, choose Drivers and Node.js, then copy the connection string and add the database name before the question mark. Percent-encode special characters in the username and password. A typical format is `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/learnai?retryWrites=true&w=majority`. Replace every placeholder privately.

### What goes to Gemini

Uploading a PDF extracts text locally on the API server. When you ask a question, the backend sends the question, relevant passages and up to five recent Gemini chat turns for that document. Older chats remain visible and are excluded from new Gemini prompts when they came from another provider. Summaries may send all extracted text in batches. Other tools use selected passages and the topic. Only use documents you have permission to share with Google.

LearnAI checks citation page numbers against the passages supplied for chat. For quizzes, it matches each supporting quote to the PDF, checks that the answer occurs in the quote and among four distinct options, then computes the answer index. These checks cannot guarantee factual correctness. Review important answers against the source.

### Quiz generation

Choose 5, 10, 15 or 20 questions. LearnAI checks each question separately. If any are missing, it asks Gemini once more for just those questions, using a wider selection of numbered PDF excerpts when available. The server looks up the original page and text for the selected excerpt. The second request may use additional Gemini quota.

When fewer questions pass than requested, the quiz opens with the actual count. For example, if 3 out of 10 pass, the quiz has 3 questions, a 3-minute optional timer and a score out of 3. Existing quizzes and attempts require no migration.

## First study session

1. Create an account, then upload a searchable PDF under **My Documents**. The default limit is 15 MiB. The API accepts a configurable 1 to 40 MiB, up to 750 pages and 1.5 million extracted characters. Split larger files. Password-protected PDFs need to be unlocked first. Image-only scans need OCR. Text on scanned pages of mixed PDFs may be absent.
2. Select **AI Chat** and ask about a specific passage. Click a returned page number to jump there. **Continue learning** returns to the most recently opened document and page. On phones switch between **Read PDF** and **Learning tools**.
3. Under **AI Actions**, choose a summary style or enter a concept. History is automatic. **Save note** marks a note for priority in history. The download button exports Markdown.
4. Create a set of flashcards, click to flip, then star, shuffle or review cards. The card library filters by document, text and review status.
5. Create a quiz, optionally set a timer of one minute per question and begin. Click a selected answer again to clear it. Submit after review. A running timer submits automatically on expiry while the page stays open. Leaving the page loses unfinished answers. The server allows a short delivery grace period and rejects expired or replayed runs.
6. **Quizzes** contains attempt history. The dashboard averages completed attempt percentages, including retakes. Weekly activity counts learning events. The performance chart covers up to ten recent attempts. Deleting a quiz removes its attempts. Deleting a PDF removes all associated material and history.

## Troubleshooting

- **Login page looks outdated**. Stop the previous server. In the new root folder, `npm pkg get version` should print `"0.1.9"`. Run `npm start`, check the startup version and open [the login page](http://localhost:5000/login). Press Ctrl+Shift+R once. The form includes a version label, Forgot password?, an OR divider and Continue with Google. Missing Google settings leave the password reset link visible.
- **Google button disabled**. Set the Web application client ID in `backend/.env`, restart and reload. Check that your exact origin is registered in Google Cloud. If Google cannot load, check whether the browser blocked Google Identity Services.
- **Previous build detected**. The launcher checks the source and generated files against a stamp written by the combined build. An old, changed or incomplete build triggers an automatic rebuild. If you need to rebuild manually, run `npm run build` from the top-level folder.


- **AI offline** means the backend has no Gemini key. Set the key, restart the server and refresh the browser. A configured key still needs project access and available quota.
- **Gemini usage limit reached** means Google rejected a request. LearnAI retries once for short delays, unless the response indicates daily or zero quota. Check your project in Google AI Studio if this persists. The app also retains its existing protection of ten generation requests per minute per account. There is no automatic switch to a different AI service.
- **No questions could be verified** means LearnAI could not match any usable questions to the selected PDF. No empty quiz is saved. Clear the topic or enter a phrase found in the PDF. A question bank without explanations may need accompanying notes. If you cannot select the text in the PDF, run OCR before uploading it.
- If you receive too few distinct flashcards, try a broader topic or fewer cards.
- For PDF issues, see [PDF upload recovery](PDF-UPLOAD-FIX.md). A local [health check](http://localhost:5000/health) checks the API and database. Use the separate Gemini check for AI access.

## Verification

Google identity tests use test-only signing keys and simulated Google certificates. Browser tests simulate the Google widget and mail transport. Use your own Google login and inbox to verify real delivery after setup.

- `npm test` runs backend and PDF tests. The tests use temporary accounts, generated PDFs, a temporary MongoDB replica set and simulated Gemini replies. The first run may download MongoDB 7.0.24. You can set `MONGOMS_SYSTEM_BINARY` to a compatible local mongod executable.
- `npm run test:browser` builds the production frontend and checks desktop and mobile layouts using Playwright. Set `CHROMIUM_PATH` to your installed Chromium executable if necessary. This also uses a temporary database and simulated replies.
- `npm run build` produces the frontend in `frontend/dist` with a same-origin API path. Prebuild and predev scripts copy the required PDF.js assets from dependencies.

## Deployment

For a single Render web service, use the repository root, Node 24, build command `npm ci --prefix backend --omit=dev && npm ci --prefix frontend --include=dev && npm run build` and start command `npm start`. Configure `NODE_ENV=production`, `TRUST_PROXY=1`, a unique random `JWT_SECRET` of at least 32 characters, `MONGO_URI`, `GEMINI_API_KEY` and `CLIENT_URL` set to the exact HTTPS site origin. Use `/health` as the health check. Allow the API host's outbound addresses in Atlas.

For separate hosting, see [DEPLOY.md](DEPLOY.md). Use the included Render Blueprint or a manual backend web service and deploy the frontend to Vercel. Keep the included `frontend/vercel.json` and remove any obsolete `frontend/vercel.ts`.

## API reference

Send the session cookie and `X-LearnAI: 1` on mutations. PDF uploads use multipart field `file`. Account responses expose model name and configuration status, never the API key. Use `backend/services/gemini.js` for the model integration and `backend/routes/index.js` for route definitions.

| API group | Routes relative to `/api` |
| --- | --- |
| Account | POST `/auth/registration-code`, `/auth/change-email-code`, `/auth/register`, `/auth/login`, `/auth/logout` · GET or PUT `/auth/profile` · PUT `/auth/change-password` |
| Google and recovery | GET `/auth/google/config` · POST `/auth/google/preview`, `/auth/google`, `/auth/forgot-password`, `/auth/reset-password` |
| Documents | POST `/documents/upload` · GET `/documents` · GET or DELETE `/documents/:id` · GET `/documents/:id/file` · PATCH `/documents/:id/progress` |
| Chat and actions | POST `/ai/chat`, `/ai/summary`, `/ai/explain-concept`, `/ai/generate-flashcards`, `/ai/generate-quiz` · GET or DELETE `/ai/chat-history/:documentId` · GET `/ai/notes/:documentId` · PATCH `/ai/notes/:id` |
| Flashcards | GET `/flashcards`, `/flashcards/document/:documentId` · PATCH `/flashcards/:id/favorite` or `/flashcards/:id/review` · DELETE `/flashcards/:id` |
| Quizzes | GET `/quizzes` · GET or DELETE `/quizzes/:id` · POST `/quizzes/:id/start` and `/quizzes/:id/submit` · GET `/quizzes/:id/results`, optionally with `?attempt=ID` |
| Dashboard | GET `/dashboard/overview`, `/dashboard/activity`, `/dashboard/analytics` |
