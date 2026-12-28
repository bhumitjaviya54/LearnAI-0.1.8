# LearnAI 0.1.9 upgrade

Use the existing Vercel project and Render service. Keep the database, private environment settings and OAuth client. Do not commit local secrets. Back up the current branch before replacing files. This release creates a separate MongoDB collection for expiring verification challenges. Existing accounts and study data need no migration.

## Before rolling out

1. Confirm transactional email works. A standard signup now needs an 8-digit code. Existing users can still sign in with their password or linked Google account. Google registration verifies the identity with Google and asks for a LearnAI password.
2. On Render keep the root directory **backend**, build command `npm ci --omit=dev`, start command `npm start`, and health path `/health`. Use Node 24. Keep `CLIENT_URL=https://learnai-studiora.vercel.app`, `NODE_ENV=production` and `TRUST_PROXY=1`.
3. Set `MAIL_PROVIDER=brevo`, `BREVO_API_KEY` and `BREVO_FROM` on Render. Use a restricted transactional email API key and a verified plain address. Disable click tracking for recovery links. Keep credentials on Render only.
4. Copy this release into your existing repository root. Preserve .env files locally. Remove any old frontend/vercel.ts and retain frontend/vercel.json. The proxy destinations use https://studiora-backend.onrender.com. Keep Vercel rooted at **frontend** with `VITE_API_BASE_URL=/api`. Review changes before pushing. Deploy the API and frontend together. Old forms need a refresh.
5. Confirm the backend startup log shows 0.1.9, the site shows 0.1.9, and https://learnai-studiora.vercel.app/api/health returns OK. A health check confirms database connectivity only.

## Trace a missing email

Request one reset for an existing account you control, then match the timestamp in Render Logs and Brevo Transactional Logs. Check spam as well. The public response deliberately protects account privacy. Only the newest link works and it expires after 15 minutes. Wait 60 seconds between requests. Do not share links or codes.

| Log entry | What to do |
| --- | --- |
| Brevo accepted transactional email | Match the message ID and tag in Brevo. Check delivery, bounces and blocked recipients. Acceptance alone does not establish delivery. |
| Brevo rejected the sending IP | Compare the blocked IP and timestamp in Brevo Settings → Security → Authorized IPs with Render → Connect → Outbound and your own request. Authorize only a recognized source. Keep blocking enabled. Render can use multiple outbound addresses. |
| HTTP 401 or 403 | Check the key is active, belongs to this Brevo account, has transactional email access and is authorized for this source. |
| Other rejection or missing receipt | Check sender verification, account activation and transactional logs. Check sending limits for HTTP 429. |
| No matching mail event | Verify the address belongs to the correct database, allow the cooldown, confirm the deployed API version and check the request status. |

Brevo tags are learnai-reset, learnai-verify, learnai-notice and learnai-check. The existing `npm run check:mail` checks configuration only for Brevo. If you have server shell access, running `npm --prefix backend run test:delivery` from the project root explicitly sends one test message to BREVO_FROM. In the backend directory use `npm run test:delivery`. A local test cannot verify Render's outbound IP. Without a shell, use the website and logs. No public diagnostic endpoint is needed.

## Verify the upgrade

- Register a fresh test address. Click **Send code**, enter the newest code and complete the form within 10 minutes. Five incorrect guesses require a fresh code. Verify password login and Google linking after signing out.
- When changing an email on Profile, verify the new mailbox and supply the current password. Google-linked email addresses remain fixed.
- Confirm the password change notification after a reset. Check that the old password fails and the new one opens the same workspace.
- Open and upload a sample PDF, generate study materials, and review the result. Never use private study material in a public test.
- For automated checks, install both packages with `npm run setup` in a fresh checkout. Run `npm test` and `npm run test:browser` with Chromium available through CHROMIUM_PATH. Tests use temporary data and simulated external providers.

If a deployment fails, roll back the frontend and backend to matching versions. Restoring 0.1.8 also restores unverified password signup. Keep credentials private and retain the database.
