# Publishing Pipdeck

From a local repo with no remote to a live URL. Assumes you already have a
GitHub account and an Azure subscription.

---

## 1. Create the GitHub repository

On <https://github.com/new>:

- **Repository name:** `pipdeck`
- **Public** or **Private** — either works
- **Do not** tick "Add a README", ".gitignore" or "Choose a license". This repo
  already has commits, and those files would create a conflict on the first
  push.

Click **Create repository**, then leave the page open — you need the URL it
shows.

## 2. Push what you have

From the repo:

```bash
git remote add origin https://github.com/YOUR-USERNAME/pipdeck.git
```

```bash
git push -u origin main
```

The first push opens a browser window to sign in to GitHub (Git for Windows
ships with Git Credential Manager, which handles this). If you are asked for a
password in the terminal instead, that will not work — GitHub stopped accepting
account passwords for git. Use a personal access token from
**Settings → Developer settings → Personal access tokens** as the password.

Check the repo page: you should see all the files and the commit history.

## 3. Create the Static Web App

In <https://portal.azure.com>, search for **Static Web Apps** → **Create**.

| Field | Value |
|---|---|
| Subscription | your subscription |
| Resource group | **Create new** → `pipdeck-rg` |
| Name | `pipdeck` — becomes part of the URL |
| Plan type | **Free** |
| Region | whichever is nearest, e.g. West Europe |
| Source | **GitHub** |

Click **Sign in with GitHub** and authorise Azure, then pick:

- **Organization:** your account
- **Repository:** `pipdeck`
- **Branch:** `main`

Under **Build Details**:

| Field | Value |
|---|---|
| Build presets | **Custom** |
| App location | `/` |
| Api location | *(leave empty)* |
| Output location | *(leave empty)* |

`App location: /` is right because the repo root *is* the site. Output location
is empty because there is no build step — no bundler, no `package.json`,
nothing to compile.

**Review + create** → **Create**.

## 4. Delete the placeholder workflow

Azure has now committed its own workflow to your repo and created the secret it
needs. The placeholder in this repo expects a differently-named secret, so it
will fail on every push if you leave it.

```bash
git pull
```

```bash
git rm .github/workflows/azure-static-web-apps.yml
```

```bash
git commit -m "Remove placeholder workflow; Azure generated its own" && git push
```

You should now have exactly one file in `.github/workflows/`, named
`azure-static-web-apps-<something>.yml`.

## 5. Watch it deploy

GitHub repo → **Actions** tab. The run takes a minute or two.

If it fails, open the run and read the log — the usual causes are a wrong app
location or the two workflows fighting over the same deployment.

## 6. Open the site

Azure portal → your Static Web App → the **URL** on the overview page, something
like `https://pipdeck-abc123.azurestaticapps.net`.

Then, with the site open, press **F12** and check the **Console** tab for
Content-Security-Policy errors. This is the one thing that reliably differs
between local and hosted, because the CSP in `staticwebapp.config.json` is only
applied by Azure. A clean console means the deployment is genuinely fine.

Pair a card and export a PDF once on the live site to confirm Scryfall is
reachable through the CSP.

---

## Afterwards

**Every push to `main` redeploys.** No further steps.

**Pull requests get their own preview URL** automatically, torn down when the PR
closes.

**A custom domain** goes under the Static Web App → **Custom domains** → **Add**.
Azure gives you a CNAME (or TXT for an apex domain) to create at your registrar,
and issues the certificate itself.

**Cost:** the Free plan covers 100 GB of bandwidth a month and includes TLS. This
site has no server side at all, so there is nothing else to bill.
