# KRIKBUZZ LIVE 🏏

### Real-Time Cricket Match Centre Powered by AI

Krikbuzz Live is a real-time cricket match centre that brings live match simulation, ball-by-ball commentary, fan interaction, predictions, leaderboard rankings and AI-powered cricket assistance into one platform.

The application combines a Next.js frontend, FastAPI backend, PostgreSQL database, WebSocket communication and Google Gemini AI.

## Features

### 1. Live Cricket Scoreboard
- Real-time match score updates.
- Automatic ball-by-ball simulation.
- Runs, wickets and overs tracking.
- Current innings and match status.
- Automatic match restart after completion.

### 2. Ball-by-Ball Commentary
- Live delivery updates.
- Four and six identification.
- Wicket notifications.
- Recent ball commentary feed.

### 3. AI-Powered Cricket Assistant
- Ask questions about the current match.
- Get answers using live match information.
- Gemini-powered cricket responses.

### 4. AI Chat Moderation
- Reviews fan messages before publication.
- Allows normal cricket discussions.
- Blocks messages classified as inappropriate.
- Prevents rejected messages from being saved or broadcast.

### 5. Fan Chat
- Real-time communication between fans.
- Persistent chat history.
- WebSocket-based message broadcasting.

### 6. Match Predictions
- Predict runs for the next over.
- Submit predictions and view prediction history.
- Store prediction records in PostgreSQL.

### 7. Fan Leaderboard

Points system:

| Activity | Points |
|---|---:|
| Each prediction | +10 |
| Each approved chat message | +2 |

Rankings are calculated using user activity stored in PostgreSQL.

### 8. Authentication
- User registration and login.
- Token-based authentication.
- Protected user operations.

## Technology Stack

**Frontend**
- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- Lucide React

**Backend**
- Python
- FastAPI
- SQLAlchemy
- Uvicorn
- WebSockets

**Database**
- PostgreSQL
- Psycopg

**Artificial Intelligence**
- Google Gemini API
- AI match assistant
- AI fan chat moderation

## System Architecture

```text
              USER
                |
                v
       NEXT.JS FRONTEND
                |
         REST API / WS
                |
                v
         FASTAPI BACKEND
          /     |      \
         /      |       \
        v       v        v
  PostgreSQL  Gemini   WebSocket
  Database     AI        Hub
        |       |          |
        |       |          v
        |       |     Connected Fans
        |       |
        v       v
  Match Data   AI Moderation
  Predictions  Ask the Match
  Chat History
  Leaderboard

       AUTOMATIC MATCH
          SIMULATOR
                |
                v
        Live Ball Updates
```

## Project Structure

```text
KRIKBUZZ-LIVE/
│
├── backend/
│   ├── main.py
│   ├── auth.py
│   ├── database.py
│   ├── models.py
│   ├── simulator.py
│   ├── gemini_service.py
│   ├── websocket_manager.py
│   ├── reset_password.py
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── app/
│   ├── public/
│   ├── package.json
│   └── package-lock.json
│
├── .gitignore
└── README.md
```

## Installation and Setup

### Prerequisites

Install:

- Python 3.12 or another compatible Python version.
- Node.js and npm.
- PostgreSQL.
- Google Gemini API key.

### Step 1: Clone or download the project

```bash
git clone YOUR_REPOSITORY_URL
cd KRIKBUZZ-LIVE
```

### Step 2: Configure the backend

```powershell
cd backend

python -m venv venv

.\venv\Scripts\Activate.ps1

pip install -r requirements.txt
```

Create a PostgreSQL database and configure the environment:

1. Copy `.env.example` to `.env`.
2. Enter your PostgreSQL credentials.
3. Add your Gemini API key.
4. Set a secure authentication secret.

### Step 3: Start the backend

```powershell
python -m uvicorn main:app --reload --port 8000
```

Backend URL:

http://127.0.0.1:8000

API documentation:

http://127.0.0.1:8000/docs

**Important:** The current backend startup expects a demo match with database ID `2` to already exist. Ensure this record is created before starting the backend on a fresh database.

### Step 4: Configure the frontend

Open another terminal:

```powershell
cd frontend

npm install

npm run dev
```

Frontend URL:

http://localhost:3000

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | API welcome |
| GET | `/api/health` | Backend health |
| GET | `/api/db-health` | Database health |
| GET | `/api/matches` | Get matches |
| GET | `/api/matches/{id}` | Get match details |
| GET | `/api/matches/{id}/balls` | Ball history |
| POST | `/api/chat/{id}` | Send moderated chat |
| GET | `/api/chat/{id}` | Chat history |
| POST | `/api/predictions/{id}` | Submit prediction |
| GET | `/api/predictions/{id}` | Prediction history |
| GET | `/api/leaderboard` | Fan leaderboard |
| GET | `/api/ai/status` | Gemini configuration |
| POST | `/api/ai/ask/{id}` | Ask the Match |
| WS | `/ws` | Live match and chat updates |

## Demo Match

The application uses an automatically simulated India vs Australia T20 demo match.

- Match ID: 2
- Ball updates: approximately every 3 seconds.
- Match simulator: automatic startup.
- Match restart: automatic after completion.
- Data source: simulator-generated cricket events.

## Security

- Keep API keys and database credentials in `.env`.
- Never commit `.env` files.
- Use `.env.example` for configuration documentation.
- Use authenticated endpoints for protected user actions.
- Validate and moderate fan chat messages before storing them.

## Future Enhancements

- Advanced prediction accuracy scoring.
- More detailed player statistics.
- Enhanced chat moderation and reporting.
- Multiple simultaneous live matches.
- Improved mobile experience.
- Production deployment and monitoring.

## Conclusion

Krikbuzz Live combines real-time cricket simulation, fan engagement, interactive predictions and AI-powered match assistance into one application.

**Built for cricket fans. Every ball matters.**