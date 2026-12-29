# CodeForge

CodeForge is an online coding workspace that combines project collaboration, an in-browser editor and terminal, containerized project environments, and AI coding agents. Project owners can invite other CodeForge users by email; owners and collaborators can open shared projects, while owners manage membership and download or delete projects.

The project is an active work in progress. This README describes the implementation currently present in the repository.

## Features

- User registration and login with JWT bearer authentication.
- Project creation from supported templates, asynchronous provisioning, and isolated Docker containers.
- Project file tree, file and folder operations, Monaco editor, and downloadable ZIP archives.
- Shared projects and owner-managed collaborator lists.
- WebSocket notifications for filesystem changes and WebSocket terminal sessions.
- AI coding agent with project file tools and chat history persisted in PostgreSQL.
- AI providers: OpenAI, Groq, Anthropic/Claude, Google Gemini, and local Ollama.
- Browser terminal powered by xterm.js.

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, Axios |
| Code editor | Monaco Editor |
| Terminal | xterm.js, xterm attach and fit addons |
| Realtime transport | WebSockets, STOMP, SockJS |
| Backend | Java 21, Spring Boot, Spring MVC, Spring Security, Spring Data JPA |
| Database | PostgreSQL |
| Authentication | JWT (OAuth2 Resource Server support), BCrypt password hashing |
| AI integration | LangChain4j, provider APIs, Ollama |
| Project runtime | Docker |
| Filesystem updates | Java WatchService-based project watcher |

## Repository layout

```text
CodeForgeFullStack/
├── CodeForge/CodeForge/       # Spring Boot API and project runtime services
│   ├── src/main/java/         # Controllers, services, entities, AI agent
│   ├── src/main/resources/    # Backend configuration
│   ├── Dockerfile
│   └── docker-compose.yml
├── CodeForgeFrontend/frontend/ # React and Vite application
└── README.md
```

## How the application works

### Authentication

Users register or log in through the REST API. Passwords are BCrypt-hashed. The backend issues a signed JWT with a configurable expiration. Authenticated REST requests send `Authorization: Bearer <token>`. The frontend currently stores the access token in browser `localStorage`; provider API keys are handled separately and are not persisted there.

### Project creation and runtime

The owner submits a project name and type. The API creates a project record and starts provisioning. Provisioning generates or prepares the template, builds a Docker image, and runs a project container. Project statuses include `CREATING`, `READY`, and `FAILED`; project responses include an error message when provisioning fails. Preview starts the project runtime and returns its project details, including the assigned host port when available.

Supported project types are `react`, `vue`, `angular`, `next` (also accepts `nextjs` and `next.js`), `node` (also accepts `nodejs`), `spring` (also accepts `springboot` and `spring-boot`), and `vite`.

Project files live below the configured projects base directory. File APIs resolve paths within the authorized project. Docker is required for provisioning, preview, and terminal operations.

### Collaboration and file updates

Only a project owner can add, list, or remove collaborators. Collaborators must already have a CodeForge account. Owners and collaborators can access shared project files and the project appears in the collaborator’s **Shared with Me** list.

File changes are written to the project filesystem. The backend watches project directories and publishes filesystem change events to the owner and collaborators over per-user STOMP queues. This keeps connected clients informed about file changes. The current implementation does not provide conflict-free, character-by-character simultaneous editing; concurrent writes to the same file can still overwrite each other.

### AI agent and API key handling

The AI chat endpoint accepts the selected provider, model, project, chat session, user message, and (for hosted providers) a user-provided API key. The agent can use project-scoped tools to read and edit files. Chat and message records are stored in PostgreSQL. API keys are sent with the request and are not stored in the database. In the frontend they are held in an in-memory React store and cleared when the page is hidden/unloaded; reloading the tab clears them.

Supported provider names are `openai`, `groq`, `anthropic`/`claude`, `gemini`, and `ollama`. Hosted providers require a key and model. Ollama requires an installed local model and uses `app.ai.ollama.base-url`, defaulting to `http://localhost:11434`. Model discovery for hosted providers uses the `X-Provider-Api-Key` header; Ollama has a separate model-list endpoint.

Use HTTPS in a deployed environment to protect credentials and project content in transit. Local in-memory handling of provider keys does not replace transport security.

### WebSocket and terminal flow

The backend exposes a SockJS STOMP endpoint at `/api`. Clients connect with the JWT in the STOMP `Authorization` CONNECT header. Application destinations use the `/app` prefix and personal updates are sent to `/user/queue/...` subscriptions.

- File operations publish to `/app/files`; subscribe to `/user/queue/files` for operation results and watcher events.
- Terminal actions publish to `/app/terminal`; subscribe to `/user/queue/terminal/{connectionId}` for terminal output and status events.

## Getting started (local development)

### Requirements

- Java 21
- Node.js and npm
- PostgreSQL
- Docker Engine/Desktop, available to the backend process
- Ollama only if you want to use local Ollama models

### 1. Configure PostgreSQL and backend environment

Create a PostgreSQL database and set the backend environment variables. The backend can also read a `.env` file from `CodeForge/CodeForge/` through Spring’s optional environment import. Start from `.env.example`; provide your own local values and do not commit real secrets.

```dotenv
DB_NAME=codeforge
DB_USER=codeforge
DB_PASSWORD=replace-with-a-strong-password
JWT_SECRET=replace-with-a-random-secret-at-least-32-bytes-long
```

The default database URL is `jdbc:postgresql://localhost:5432/${DB_NAME}`. For a different database host, set `DATABASE_URL`. Other supported settings include `DATABASE_USERNAME`, `DATABASE_PASSWORD`, `SERVER_PORT` (default `8080`), `CODEFORGE_PROJECTS_BASE` (default `./projects`), `DDL_AUTO` (default `update`), and `JWT_EXPIRATION_SECONDS` (default `3600`). `JWT_SECRET` must be at least 32 bytes.

### 2. Start the backend

From the backend directory:

```bash
cd CodeForge/CodeForge
./mvnw spring-boot:run
```

On Windows PowerShell:

```powershell
cd CodeForge/CodeForge
.\mvnw.cmd spring-boot:run
```

The API listens on `http://localhost:8080` by default. Keep Docker available to the backend for project provisioning and terminal functionality.

### 3. Start the frontend

In a second terminal:

```bash
cd CodeForgeFrontend/frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and WebSocket traffic to `http://localhost:8080`.

### Docker Compose deployment

`CodeForge/CodeForge/docker-compose.yml` runs the backend with a Docker-in-Docker service and a persistent volume for generated projects. It expects an external PostgreSQL database. Set `DATABASE_URL`, `DB_USER`, `DB_PASSWORD`, and `JWT_SECRET` in the environment before starting it:

```bash
cd CodeForge/CodeForge
docker compose up --build
```

The Docker-in-Docker service is configured as privileged so the application can create and run project containers. Review that deployment choice and network exposure for your hosting environment.

## REST API

Unless marked public, routes require `Authorization: Bearer <accessToken>`. UUID path/query values are project or user UUIDs. JSON examples show the request or response body. Standard errors use Spring HTTP status responses; validation or business errors include a message/detail where available.

### Authentication

| Method and route | Access | Request | Response |
| --- | --- | --- | --- |
| `POST /api/auth/register` | Public | `{"name":"Ada Lovelace","email":"ada@example.com","password":"a-strong-password"}` | `AuthResponse` |
| `POST /api/auth/login` | Public | `{"email":"ada@example.com","password":"a-strong-password"}` | `AuthResponse` |

`AuthResponse` shape:

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 3600,
  "user": {
    "id": "<uuid>",
    "username": "ada-12345678",
    "email": "ada@example.com",
    "firstName": "Ada",
    "lastName": "Lovelace"
  }
}
```

Registration requires a name up to 100 characters, a valid email up to 254 characters, and a password from 8 to 72 characters. Duplicate email returns `409 Conflict`; invalid login returns `401 Unauthorized`.

### Projects and collaborators

Project response shape:

```json
{
  "id": "<project-uuid>",
  "name": "my-project",
  "appType": "react",
  "status": "READY",
  "errorMessage": null,
  "hostPort": 3001,
  "ownerName": "ada-12345678"
}
```

| Method and route | Access | Request | Response / behavior |
| --- | --- | --- | --- |
| `POST /api/projects` or `POST /api/projects/create` | Authenticated | `ProjectRequest`: `{"name":"my-project","type":"react"}`. Aliases `appName` and `appType` are accepted. | `202 Accepted`, `ProjectResponse`; project provisioning begins. |
| `GET /api/projects` | Authenticated | — | Array of projects owned by the user. |
| `GET /api/projects/shared` | Authenticated | — | Array of projects shared with the user. |
| `GET /api/projects/{projectId}` | Owner or collaborator | — | `ProjectResponse`. |
| `GET /api/projects/{projectId}/tree` | Owner or collaborator | — | Root `FileNode` with `name`, `isDirectory`, and child `children`. |
| `GET /api/projects/{projectId}/download` | Owner or collaborator | — | ZIP file; returns `409` if project is not ready. |
| `POST /api/projects/{projectId}/preview` | Owner or collaborator | — | Starts preview and returns `ProjectResponse`. |
| `GET /api/projects/{projectId}/collaborators` | Owner only | — | Array of `{"id":"<user-uuid>","email":"person@example.com"}`. |
| `POST /api/projects/{projectId}/collaborators` | Owner only | `{"email":"person@example.com"}` | `201 Created`; user must already have an account. |
| `DELETE /api/projects/{projectId}/collaborators/{collaboratorId}` | Owner only | — | `204 No Content`. |
| `DELETE /api/projects/{projectId}` | Owner only | — | `204 No Content`; deletes project resources and record. Deletion is rejected while provisioning. |

### Files

File endpoints take `projectId` and `path` as query parameters unless indicated otherwise. They require project owner or collaborator access.

| Method and route | Request | Response |
| --- | --- | --- |
| `GET /api/files/list?projectId={id}&path=.` | Optional `path` (defaults to `.`) | Array of entry names. |
| `GET /api/files/exists?projectId={id}&path=src/App.jsx` | — | `{"path":"src/App.jsx","exists":true}` |
| `GET /api/files?projectId={id}&path=src/App.jsx` | — | `{"path":"src/App.jsx","content":"..."}` |
| `GET /api/files/content?projectId={id}&path=public/logo.png` | — | Raw bytes with detected content type and `X-Content-Type-Options: nosniff`. |
| `POST /api/files/file?projectId={id}&path=src/NewFile.jsx` | — | `201 Created`, `{"message":"File created successfully","path":"src/NewFile.jsx"}`. |
| `POST /api/files/folder?projectId={id}&path=src/components` | — | `201 Created`, `{"message":"Folder created successfully","path":"src/components"}`. |
| `PUT /api/files?projectId={id}&path=src/App.jsx` | Plain-text request body containing the full file content. | `{"message":"File saved successfully","path":"src/App.jsx"}`. |
| `DELETE /api/files?projectId={id}&path=src/OldFile.jsx` | — | `{"message":"Deleted successfully","path":"src/OldFile.jsx"}`. |

### AI agent

| Method and route | Access | Request | Response |
| --- | --- | --- | --- |
| `POST /api/ai/chat` | Authenticated | `UserAiChat` JSON shown below. | Text response containing the agent reply. |
| `GET /api/ai/models?provider={provider}` | Authenticated | Header `X-Provider-Api-Key: <provider-key>` | Array of model ID strings for the provider. |
| `GET /api/ai/ollama/models` | Authenticated | — | Array of locally installed Ollama model names. |

Chat request:

```json
{
  "userMessage": "Add a responsive navigation bar",
  "sessionId": "<chat-session-uuid>",
  "projectId": "<project-uuid>",
  "agentName": "openai",
  "modelId": "<provider-model-id>",
  "modelName": null,
  "userApiKey": "<provider-key>"
}
```

`userMessage`, `sessionId`, `projectId`, and `agentName` are required. `modelId` and `userApiKey` are used by hosted providers. Ollama uses `modelName` and does not require a hosted API key. Provider values include `openai`, `groq`, `gemini`, `claude`/`anthropic`, and `ollama`.

### WebSocket STOMP messages

Connect to SockJS `/api` and send the bearer token as the STOMP CONNECT `Authorization` header. The broker uses `/app` for application messages and `/queue` for user queues.

#### Project file operations

Send to `/app/files`:

```json
{
  "projectId": "<project-uuid>",
  "operation": "READ",
  "path": "src/App.jsx",
  "content": null
}
```

Supported operations: `CREATE_FILE`, `CREATE_FOLDER`, `DELETE`, `WRITE`, and `READ`. `content` is required for `WRITE`. Subscribe to `/user/queue/files`. Responses use `FileOperationEvent`: `{ "projectId": "...", "type": "READ_SUCCESS", "path": "src/App.jsx", "content": "...", "error": null }`. Errors have `type: "ERROR"` and an error message. Filesystem watcher events also arrive on this queue with the change type and path.

#### Terminal

Send to `/app/terminal`:

```json
{
  "action": "OPEN",
  "projectId": "<project-uuid>",
  "connectionId": "<connection-uuid>",
  "data": null,
  "columns": 100,
  "rows": 30
}
```

Supported actions: `OPEN`, `INPUT`, `INTERRUPT`, `RESIZE`, and `CLOSE`. `INPUT` uses `data`; `RESIZE` uses `columns` and `rows`. Subscribe to `/user/queue/terminal/{connectionId}`. Events have the shape `{"projectId":"...","connectionId":"...","type":"OUTPUT","data":"...","error":null}`; types include status/output/error/exit events.

## Current scope and planned work

CodeForge is not finished. The current implementation provides project collaboration and file change notifications, but not conflict-free editor synchronization. Planned directions include expanding agent capabilities (such as rollback) and evaluating a move from the current monolithic backend to a service-based architecture as the product grows.

## Inspiration

The project’s architecture was informed in part by a Replit architecture playlist: [YouTube playlist](https://youtube.com/playlist?list=PLm4khKImW62HGo5vVDLYYXIh2FsNI4lVW&si=As55sjsVOnEgFHg3). Filesystem watching behavior was implemented in Java with `WatchService` rather than using Node.js Chokidar.
