# Publishing it (10 minutes)

The build is a static site: `npm run build` writes everything to `dist/`, with no server, no API keys and no environment variables.

## 1. GitHub

```bash
git init -b main            # already done in this folder
git add . && git commit -m "Bhookamp"   # already committed
# create an empty public repo named Bhookamp on github.com, then:
git remote add origin https://github.com/GarvitOfficial/Bhookamp.git
git push -u origin main
```

## 2. Live demo — pick one

**Vercel (fastest, gives the cleanest URL)**

```bash
npx vercel --prod
```

Accept the defaults; the project is already a Vite app, so Vercel detects the framework, the build command (`npm run build`) and the output directory (`dist`). You get a `*.vercel.app` URL to paste into Devpost.

**Netlify drop (no CLI, drag and drop)**

Run `npm run build`, then drag the `dist` folder onto https://app.netlify.com/drop.

**GitHub Pages (no extra account)**

The repo already contains `.github/workflows/pages.yml`, so pushing to `main` publishes to `https://garvitofficial.github.io/Bhookamp/`. In the repo: Settings → Pages → Source: "GitHub Actions" (one click, once).

## 3. Devpost

- Paste `docs/submission-draft.md` into the description fields.
- Upload the five screenshots in `docs/screenshots/` (3:2, in order) as the gallery.
- Video: `docs/bhookamp-demo.mp4` (72 s, 1440×900, H.264) can be uploaded to YouTube (unlisted) and linked, or attached if the form takes a file.
- Add the repo URL and the live URL.
