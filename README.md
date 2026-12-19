# Family Missions

A shareable packing-list app for Naval, Noah, and Mason. Open a link on an iPhone or iPad, check items off, and the progress stays in Postgres for every device.

No sign-in is required. Anyone with the link can view a plan and update that person's checks.

## Run it

PostgreSQL needs a database named `family_missions` and a login that matches `DATABASE_URL`. This app defaults to:

```
postgres://family:family@127.0.0.1:5432/family_missions
```

```bash
npm install
npm run build
npm start
```

The server listens on port 3000. On startup it creates the tables and, if it is missing, seeds **Texas Packing Mission!** for Noah and Mason.

- Checklist: `http://localhost:3000/p/texas-packing-mission/noah`
- Mason's list: `http://localhost:3000/p/texas-packing-mission/mason`
- Manage plans: `http://localhost:3000/manage`

## Plans

From Manage plans you can create a list, edit it, delete it, or import Markdown or JSON. Copy a plan link, or Noah's or Mason's link, and paste it into iMessage.

A pasted checklist looks like `examples/texas-packing-mission.md`. A JSON plan looks like `examples/plan.sample.json`. If an import does not name anyone, it uses Noah and Mason.

The starter Texas list is inserted again only when that slug is gone, so edits stick around and a deleted starter list returns the next time the server boots.

## iPad Home Screen

On the iPad, open the plan link in Safari, tap Share, then Add to Home Screen. The Missions icon opens the list full screen.

## Deploy

The app is a Node server, a React build, and Postgres. `render.yaml` creates the web service and the database on Render.

Render:
1. Push this repo and create a new Blueprint from `render.yaml`.
2. Render builds with `npm install --include=dev && npm run build` and starts with `npm start`.
3. The Blueprint sets `DATABASE_URL` from the Postgres database. The server creates tables and seeds the Texas list on boot.
4. Open the Render URL, then add each kid's link to the iPad Home Screen.

Railway:
1. Create a project with a Postgres plugin and a Node service from this repo.
2. Set the build command to `npm install --include=dev && npm run build` and the start command to `npm start`.
3. Set `DATABASE_URL` to the Railway Postgres URL and `NODE_ENV` to `production`.
4. Railway provides `PORT`. The server listens on it.

Vercel is a static host and does not run this Express server or Postgres process. Use Render or Railway.

Local production check: `npm install`, `npm run build`, `npm start`.

## Checks

```bash
npm test
```
