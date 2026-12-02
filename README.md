# GuildMe — Community Chat Platform

**Project category:** Full Stack Web-Based Project  
**Status:** Capstone MVP source code; requires a configured Supabase project and deployment before it is publicly usable.

## Project description

GuildMe is a responsive, Discord-inspired community platform. Users can register and sign in, create or join communities using a server ID, organize conversations in text channels, and chat live. Owners and admins can create channels; users can edit or delete their own messages.

## Problem statement

Small communities often need a focused space to organize conversations without the overhead of a large collaboration platform. GuildMe provides a simple, role-aware workspace with authenticated community membership and persistent, real-time chat.

## Objectives

- Provide email/password registration, login, and session persistence.
- Support creating communities and joining them with a shared server ID.
- Organize discussion into text channels.
- Persist and retrieve messages from Supabase PostgreSQL.
- Deliver live message updates using Supabase Realtime.
- Protect community data with access-token verification and Row Level Security (RLS).
- Provide a responsive desktop and mobile interface.

## Features

- Supabase Auth signup, login, logout, and persisted sessions.
- Server creation and joining by server UUID.
- Owner/admin-only channel creation.
- Read and send channel messages; edit or delete messages authored by the signed-in user.
- Realtime message inserts.
- API input validation and user-visible errors.
- Responsive navigation and chat layout.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, JavaScript, CSS, lucide-react |
| Backend | Node.js, Express |
| Authentication | Supabase Auth (email and password; JWT access tokens) |
| Database | Supabase PostgreSQL with Row Level Security |
| Realtime | Supabase Realtime / Postgres Changes |

This is a **Full Stack Web-Based Project**, not an AI integration project. No AI model or AI API is used.

## Architecture

### Frontend architecture and technologies

`frontend/src/App.jsx` contains the authentication and chat interface. `frontend/src/lib/supabase.js` initializes Supabase Auth and Realtime; `frontend/src/lib/api.js` sends authenticated requests to the Express API. Vite serves the React app during development.

### Backend architecture and technologies

`backend/src/server.js` exposes the REST API. Protected routes require a Supabase bearer token. The API validates the token with Supabase Auth and creates a Supabase client carrying that user's token; database access therefore remains subject to RLS. The backend uses the anon/public key only—never a service-role key.

### Supabase database integration

The app connects directly to the configured Supabase project. Supabase Auth manages users and sessions. The API and frontend read/write PostgreSQL records through Supabase; RLS policies enforce membership and authorship. Supabase Realtime delivers message insert events to connected clients.

Run [`database/schema.sql`](./database/schema.sql) in the Supabase SQL Editor before starting the application. This creates the tables, indexes, profile trigger, secure database functions, RLS policies, and Realtime publication entry.

### Database schema / tables

| Table | Purpose |
|---|---|
| `profiles` | Display name and optional avatar, linked to `auth.users` |
| `servers` | Community details and owner |
| `server_members` | Membership and `owner` / `admin` / `member` role |
| `channels` | Text channels within a server |
| `messages` | Channel messages with author and timestamp |

The `create_server` database function atomically creates a server and its owner membership. `join_server` adds the authenticated user as a member without allowing a user to grant themselves an elevated role.

### Authentication and authorization

- Users sign up and log in through Supabase Auth.
- The frontend attaches the current access token to protected API requests.
- The API validates each token with `auth.getUser()`.
- RLS protects server, membership, channel, and message records.
- Server members can read their server's channels and messages.
- Only owners/admins can create channels.
- Users can update or delete only their own messages.
- Server IDs act as shareable join identifiers; access to channel content still requires membership.

## API endpoints

All endpoints except `GET /api/health` require `Authorization: Bearer <Supabase access token>` and JSON request bodies where applicable.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | API health check |
| GET | `/api/servers` | List the signed-in user's servers and membership roles |
| POST | `/api/servers` | Create a server and owner membership; body: `{ "name": "..." }` |
| POST | `/api/servers/:serverId/join` | Join a server by UUID |
| GET | `/api/servers/:serverId/channels` | List channels for a server the user belongs to |
| POST | `/api/servers/:serverId/channels` | Create a channel (owner/admin); body: `{ "name": "..." }` |
| GET | `/api/channels/:channelId/messages` | Load recent channel messages |
| POST | `/api/channels/:channelId/messages` | Send a message; body: `{ "content": "..." }` |
| PATCH | `/api/messages/:messageId` | Edit the signed-in user's message; body: `{ "content": "..." }` |
| DELETE | `/api/messages/:messageId` | Delete the signed-in user's message |

The REST API is documented here. Supabase platform API and authentication documentation are linked in [References and documentation](#references-and-documentation).

## AI integration details

Not applicable. GuildMe is a non-AI, full-stack web application and does not connect to a model or AI API.

## Project folder structure

```text
GuildMe/
├── backend/
│   ├── src/server.js       # Express API and token verification
│   ├── .env.example
│   └── package.json
├── database/
│   └── schema.sql          # Supabase PostgreSQL schema, functions, and RLS
├── frontend/
│   ├── src/
│   │   ├── lib/
│   │   │   ├── api.js      # Authenticated API client
│   │   │   └── supabase.js # Supabase client
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Installation and setup

### Requirements

- Node.js 20 or newer and npm.
- A Supabase project.

### 1. Configure Supabase

1. Create a Supabase project and open its SQL Editor.
2. Run the entire `database/schema.sql` script.
3. In **Project Settings → API**, copy the project URL and anon/public key.
4. In **Authentication → URL Configuration**, add `http://localhost:5173` to the allowed redirect/site URLs.
5. In **Database → Replication** (or Realtime settings), confirm Realtime is enabled for `public.messages`.
6. If newly created RPC functions are not recognized immediately, refresh the Supabase API schema cache or wait briefly and retry.

### 2. Configure environment variables

Copy `frontend/.env.example` to `frontend/.env` and `backend/.env.example` to `backend/.env`. Replace placeholders with the same Supabase project URL and anon/public key.

Frontend:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_API_URL=http://localhost:4000
```

Backend:

```dotenv
PORT=4000
FRONTEND_URL=http://localhost:5173
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
```

Only the anon/public key belongs in these local environment files. Never commit `.env` files or expose a Supabase `service_role` key. `.gitignore` excludes local environment files.

### 3. Install and run

Open two terminals from the `GuildMe` project directory:

```bash
cd backend
npm install
npm run dev
```

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. To test chat across accounts, register a second user in a separate browser/private window and join the first account's server using its ID.

### Troubleshooting a blank page

Do not open `frontend/index.html` with VS Code's **Go Live** / Live Server. It serves the source files as static HTML and does not compile React JSX or load Vite environment variables. Start the frontend with `npm run dev` from `frontend/` and open the Vite URL (normally `http://localhost:5173`). If Supabase credentials are missing, GuildMe now displays a setup message; add them to `frontend/.env` and restart Vite.

## Environment variables

| Variable | Used by | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | Frontend | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend | Supabase anon/public key |
| `VITE_API_URL` | Frontend | Express API base URL |
| `SUPABASE_URL` | Backend | Supabase project URL |
| `SUPABASE_ANON_KEY` | Backend | Supabase anon/public key used with the user's JWT |
| `PORT` | Backend | API port (default `4000`) |
| `FRONTEND_URL` | Backend | Allowed browser origin for CORS |

## Application screenshots

No screenshots are included yet. Capture genuine screenshots after configuring Supabase and running the application; add them to the repository (for example, under `docs/screenshots/`) and link them here before submission. Do not use mockups as evidence of working functionality.

## Deployment details

The project has **not been deployed or published from this workspace**. A live URL and accessible GitHub repository must be supplied by the project owner after deployment. For deployment, host the Vite frontend and Express backend on services that support Node.js, configure the environment variables above in each service, set the frontend origin in backend `FRONTEND_URL`, and add the deployed frontend URL to Supabase Auth's allowed site URLs. Apply the schema to the production Supabase project and test Auth, membership, RLS, and Realtime with separate user accounts.

## Future enhancements

- Invitation links and configurable server privacy.
- Server member management and safe role assignment UI.
- Message pagination, search, attachments, and moderation tools.
- Automated API/UI tests and deployment pipeline.
- Add genuine application screenshots and a deployed demo URL.

## References and documentation

- [Supabase documentation](https://supabase.com/docs)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase PostgreSQL and Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase Realtime](https://supabase.com/docs/guides/realtime)
- [Supabase JavaScript client](https://supabase.com/docs/reference/javascript/introduction)
- [Express documentation](https://expressjs.com/)
- [React documentation](https://react.dev/learn)
- [Vite documentation](https://vite.dev/guide/)
