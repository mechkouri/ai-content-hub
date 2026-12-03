# Putting the app online for free

| Part                     | Service         | Configured by           |
| ------------------------ | --------------- | ----------------------- |
| Database, sign-in, files | Supabase (free) | the Supabase dashboard  |
| API                      | Render (free)   | `render.yaml`           |
| Web app                  | Netlify (free)  | `apps/web/netlify.toml` |

Good for testing and first demos. See "Limits" before a client relies on it. Allow about 30 minutes.

Type every password and key yourself, only into these dashboards. Never send them in a chat or an email and
never commit them.

## 1. Supabase

You can reuse the project you develop with. The online app and your computer then share the same data. For
real clients, create a separate project, put its connection strings in your local `.env`, run
`pnpm --filter @aich/database db:deploy`, then put your development values back.

1. **Storage** → new bucket → name `private-files` → leave **Public** off.
2. Collect these values (Project settings):
   - the project URL (`https://....supabase.co`)
   - the `anon` public key (for the web app)
   - the `service_role` key (for the API only, never for the web app)

If you reuse your development project, also add `STORAGE_BUCKET=private-files`, `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` to your local `.env`, so your computer and the online app see the same files.
Files uploaded earlier are only on your computer (see the README).

## 2. API on Render

1. Sign up at render.com with your GitHub account.
2. **New → Blueprint** → choose this repository. Render reads `render.yaml`.
3. Fill in the values it asks for:

| Setting                                           | Value                                                      |
| ------------------------------------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_JWKS_URL` | the same as in your local `.env`                           |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`       | from step 1                                                |
| `ENCRYPTION_KEY`                                  | **the same as in your `.env`** if you share the database   |
| `OPENROUTER_API_KEY`                              | as in your `.env`                                          |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`   | as in your `.env`                                          |
| `WEB_ORIGIN`                                      | `https://example.netlify.app` for now; corrected in step 4 |

4. When the deploy finishes, open `https://<your-api>.onrender.com/api/health`. It should show
   `"status":"ok"`.

## 3. Web app on Netlify

1. Sign up at netlify.com with your GitHub account.
2. **Add new project → Import an existing project** → choose this repository.
3. Leave **Base directory** empty and set **Package directory** to `apps/web`.
4. Add these environment variables before the first deploy:

| Setting                         | Value                                 |
| ------------------------------- | ------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | the project URL                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the `anon` key (never `service_role`) |
| `NEXT_PUBLIC_API_URL`           | `https://<your-api>.onrender.com/api` |

5. Deploy. These three values are built into the pages, so redeploy after changing one.

## 4. Connect the two

1. Render → your service → **Environment** → set `WEB_ORIGIN` to the Netlify address, exactly, with no
   slash at the end (`https://<your-site>.netlify.app`).
2. Supabase → **Authentication → URL configuration** → set **Site URL** to the same address, so that
   confirmation emails lead to the online app.
3. On the same screen add to **Redirect URLs** the address followed by `/reset-password`, so that the
   "Forgot your password?" email works. Add `http://localhost:3000/reset-password` for your computer.
4. Supabase's built-in email is for testing only (a few messages an hour). Before real users sign up,
   set up your own sender under **Authentication → Emails → SMTP settings**.

## 5. Keep the API awake

Render's free service sleeps after 15 minutes without visitors, and scheduled posts wait while it sleeps.
In a free uptime monitor (for example UptimeRobot or cron-job.org), call
`https://<your-api>.onrender.com/api/health` every 10 minutes.

## 6. Check it works

- [ ] Sign up or sign in on the Netlify address
- [ ] Upload a picture, then redeploy the API on Render: the picture must still be there
- [ ] Add a source and write one article
- [ ] Schedule a test post a few minutes ahead on a test channel

## Limits

- Render: 750 free hours a month (enough for one service that never sleeps), little memory, restarts possible.
- Netlify: 300 credits a month. A production deploy costs 15, and every push to `main` deploys. When you push
  often, stop automatic publishing in Netlify and deploy by hand.
- Supabase: 500 MB of data, 1 GB of files, no backups to rely on.
- AI: the free models have daily limits shared by everyone who uses the app.

Plans change. Check each service's current limits when you sign up.

## If something fails

| What you see                              | Likely cause                                                     |
| ----------------------------------------- | ---------------------------------------------------------------- |
| Pages load but every request fails        | `WEB_ORIGIN` or `NEXT_PUBLIC_API_URL` is wrong                   |
| API deploy stops with "Storage bucket..." | the bucket is missing or public, or the service key is wrong     |
| Signed in but "unauthorized"              | the API and web app point at different Supabase projects         |
| Saved channel logins no longer work       | `ENCRYPTION_KEY` differs from the one used to save them          |
| Netlify build cannot find a module        | add the environment variable `PNPM_FLAGS` = `--shamefully-hoist` |
| First request takes about a minute        | the API was asleep (step 5)                                      |
