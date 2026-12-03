# Worldseed suggestions API (Cloudflare Worker + D1)

The GitHub Pages build of the game has no server, so the WHAT NEXT? ideas go here.
Same routes and JSON as `game/frontend/server/suggestionsApi.ts` (the dev server's version).

- URL: https://worldseed-suggestions.minhnguyencntt.workers.dev/api/suggestions
- Database: D1 `worldseed` (schema in `schema.sql`)
- Limits: prompt 1-500 characters, 5 ideas per minute per IP, CORS only for `ALLOWED_ORIGINS`

```bash
cd worker
npm install
npx wrangler login
npx wrangler deploy                                              # deploy the Worker
npx wrangler d1 execute worldseed --remote --file schema.sql     # create the table (once)
npx wrangler d1 execute worldseed --remote --command "SELECT * FROM suggestions ORDER BY id DESC LIMIT 20"
```

The Pages workflow (`.github/workflows/pages.yml`) builds the game with
`VITE_SUGGESTIONS_URL` from the repository variable `SUGGESTIONS_URL`.
