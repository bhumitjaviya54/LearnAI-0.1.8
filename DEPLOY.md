# Deploy LearnAI 0.1.8 on Vercel and Render

The browser uses the Vercel address for the site and its API. Vercel forwards /api requests to Render. Render runs the Express server, reads PDFs, connects to MongoDB Atlas and calls Gemini and your selected email provider. The app stores PDFs and study records in MongoDB. No new storage service is required.

## 1. Update GitHub

Extract the ZIP into a fresh folder and keep your old project as a backup. Commit the source files with the `backend` and `frontend` folders at the repository root. If updating an existing checkout, **remove the old frontend/vercel.json**. This release uses `frontend/vercel.ts` and Vercel accepts only one configuration file. Keep `.gitignore`. Exclude `.env`, `node_modules`, `dist`, uploaded PDFs and credentials.

## 2. Set up password reset email

### Brevo on Render Free

1. In Brevo, open **Settings → Senders, domains, IPs**. Add and verify the sender address you want to use for password resets. Follow Brevo's domain authentication steps for a domain you control. Use the exact sender email as `BREVO_FROM`. Keep tracking off for password reset links.
2. Under **SMTP & API → API keys**, generate a restricted API key. Set **Transactional email** to **All** and leave every other permission at **None**. Copy the secret once into your password manager. Never commit the key or share it in screenshots. Use an API key here, not an SMTP key.
3. Add the three email settings in the Render table below. If switching from SMTP or Resend, change the existing `MAIL_PROVIDER` value to `brevo`. This is required even if both Brevo fields are present. Leave the other providers' credentials out of a new service.
4. Use the Vercel production origin for `CLIENT_URL`. For example, `https://learnai-studiora.vercel.app` is correct only if that is your site. Do not include /login. The reset link will open this site.
5. After deployment test a registered email you own. A successful request in the browser is deliberately generic. Check the transactional logs in Brevo and your inbox to verify delivery. Open the newest link within 15 minutes, reset once and sign in with the new password. Check spam and sender verification if necessary. If Brevo reports unauthorized IPs, compare the request against your Render outbound ranges. Check for revoked or inactive keys and rotate the key on Render if needed.

The email API uses HTTPS and requires no SMTP port. If email is not ready yet, a manual deployment can omit the Brevo credentials. Password recovery will stay unavailable until they are added.

### Other providers

Existing Resend users can keep `MAIL_PROVIDER=resend`, `RESEND_API_KEY` and a plain `RESEND_FROM` address on a verified domain. Local SMTP remains supported. Only the explicitly selected provider handles each send. See START-HERE.txt.

## 3. Deploy the backend first

In [Render](https://dashboard.render.com/), create a **Web Service** from your GitHub repository. Select Node and the Free instance for a small demo. These are the manual settings.

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` |
| Health check | `/health` |

Alternatively, create a Render Blueprint from the included `render.yaml`. It sets the same commands, selects the free plan, generates a JWT secret and asks for your configuration. Choose one deployment method.

### Environment variables on Render

| Name | Value |
| --- | --- |
| NODE_VERSION | `24.24.0` |
| NODE_ENV | `production` |
| TRUST_PROXY | `1` |
| MONGO_URI | Your Atlas driver URI including the original LearnAI database name |
| JWT_SECRET | A unique random secret of 32 or more characters. Keep your previous secret only if still private |
| CLIENT_URL | Your production Vercel origin, e.g. `https://my-study-app.vercel.app`. If unknown, use `https://setup.invalid` temporarily and complete step 5 before testing sign-in |
| GOOGLE_CLIENT_ID | Web OAuth client ID ending in `.apps.googleusercontent.com` |
| GEMINI_API_KEY | Private Gemini key from Google AI Studio |
| GEMINI_MODEL | `gemini-3.5-flash-lite` or your existing supported model |
| MAX_PDF_MB | `15` |
| MAIL_PROVIDER | `brevo` |
| BREVO_API_KEY | Restricted Brevo API key |
| BREVO_FROM | Verified Brevo sender email address |

Render sets PORT. Leave SERVE_WEB unset. Keep all private values out of frontend settings. Changing JWT_SECRET signs users out. Reusing your existing database keeps the user accounts, PDFs, quizzes and history.

In your Render service, open **Connect → Outbound**. In Atlas, allow the listed outbound IP ranges under **Network Access → IP Access List**. Atlas sees the backend connection. Students do not need to add their Wi-Fi IPs. Keep separate access for local development if needed. Retry the deploy if the initial database connection failed. Open the actual Render service URL with `/health` appended. Expect HTTP 200 and `OK`. The root path of the API alone can return 404.

## 4. Deploy the frontend

In [Vercel](https://vercel.com/new), import the same repository. Pick **frontend** from the two directories. Use Vite, root directory `frontend`, Node 24, install command `npm ci`, build command `npm run build` and output directory `dist`.

| Vercel variable | Value |
| --- | --- |
| RENDER_API_ORIGIN | Your Render HTTPS service origin, e.g. `https://my-study-api.onrender.com`, without `/api` |
| VITE_API_BASE_URL | `/api` |

Set these before deployment. Use your real onrender.com hostname. This version validates the origin when evaluating the Vercel config. The relative API path keeps the session cookie on the site the user visits. Redeploy Vercel after any change to either value. If you enable preview builds, use an isolated test backend and database for previews.

## 5. Finish connecting the sites

1. Copy the stable production URL from Vercel. Set Render's `CLIENT_URL` to exactly that HTTPS origin, without a path, and redeploy Render. This is the base for reset links and the allowed browser origin. Never leave the temporary setup value active.
2. Add that same origin to the Web client in [Google Cloud → Clients](https://console.cloud.google.com/auth/clients) under **Authorized JavaScript origins**. For public sign-in, configure the appropriate external audience and publishing status. Keep your localhost origins if you still develop locally.
3. Visit `/api/health` on the Vercel site. Expect `OK`. Open `/login` and check for v0.1.8. Register an account you control and try signing in again, including Google if configured.
4. Choose **Forgot password?** for your registered address. Check Brevo's transactional logs and your inbox. Open the link, change your password and sign in. The app displays the same acknowledgement for unknown addresses and known addresses. It does not prove delivery.
5. Upload a small searchable PDF, read it, try a question and submit a quiz. Refresh to check that data persists.

## Common issues

| Symptom | Check |
| --- | --- |
| Render fails to start | Atlas network access, database credentials, HTTPS CLIENT_URL, JWT_SECRET and Node version |
| API works on Render but Vercel shows HTML or a 404 | Confirm the frontend root, remove any old vercel.json, check RENDER_API_ORIGIN and redeploy |
| Sign-in returns 403 | Match CLIENT_URL to the exact site currently open. A preview URL differs from production |
| Mail unavailable | Check MAIL_PROVIDER, BREVO_API_KEY, BREVO_FROM and domain verification. Render Free blocks the usual SMTP ports |
| Slow first visit or AI timeout | Free Render services sleep after inactivity. Open the health URL and wait for the service to wake. Vercel limits external rewrites to 120 seconds. Check existing results before retrying and use a smaller PDF or topic for long jobs |

Provider references include [Render free services](https://render.com/docs/free), [outbound addresses](https://render.com/docs/outbound-ip-addresses), [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-ts), [Vercel limits](https://vercel.com/docs/limits), [Brevo send email](https://developers.brevo.com/reference/send-transac-email), [Resend send email](https://resend.com/docs/api-reference/emails/send-email) and [Resend errors](https://resend.com/docs/api-reference/errors).
