
import asyncio

from fastapi import (
    FastAPI,
    HTTPException,
    Depends,
    WebSocket,
    WebSocketDisconnect
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import text, func

from database import engine, Base, get_db, SessionLocal
import models

from auth import router as auth_router, get_current_user
from simulator import simulate_match
from websocket_manager import manager
from gemini_service import (
    ask_gemini,
    is_gemini_configured,
    moderate_chat_message
)


# ==========================================
# APPLICATION
# ==========================================

app = FastAPI(
    title="Krikbuzz Live API",
    description="Real-time cricket match centre with Gemini AI",
    version="2.2.0"
)

active_simulators = {}

DEMO_MATCH_ID = 2


# ==========================================
# AUTOMATIC DEMO MATCH CONTROLLER
# ==========================================

async def run_demo_forever(match_id: int):

    print(f"Automatic simulator started for match {match_id}")

    while True:

        try:
            await simulate_match(match_id)

            print("Match completed. Restarting in 8 seconds...")

            await asyncio.sleep(8)

            db = SessionLocal()

            try:
                match = db.query(models.Match).filter(
                    models.Match.id == match_id
                ).first()

                if not match:
                    print("Demo match not found.")
                    return

                # Clear previous ball history
                db.query(models.Ball).filter(
                    models.Ball.match_id == match_id
                ).delete(synchronize_session=False)

                # Reset the same match
                match.name = "India vs Australia"
                match.team1 = "India"
                match.team2 = "Australia"

                match.status = "live"
                match.current_score = "0/0"
                match.overs = 0.0

                match.innings = 1
                match.wickets = 0
                match.batting_team = "India"

                match.target = None
                match.winner = None

                db.commit()

                print("Match reset successfully.")

                await manager.broadcast(
                    {
                        "type": "match_reset",
                        "status": "live",
                        "message": (
                            "A new India vs Australia match is starting!"
                        )
                    },
                    match_id
                )

            finally:
                db.close()

            await asyncio.sleep(1)

        except asyncio.CancelledError:
            print("Automatic simulator stopped.")
            raise

        except Exception as error:
            print("Automatic simulator error:", repr(error))
            await asyncio.sleep(5)


def launch_demo_simulator(match_id: int):

    existing_task = active_simulators.get(match_id)

    if existing_task and not existing_task.done():
        print("Simulator is already running.")
        return

    task = asyncio.create_task(
        run_demo_forever(match_id)
    )

    active_simulators[match_id] = task

    def remove_task(completed_task):

        if active_simulators.get(match_id) is completed_task:
            active_simulators.pop(match_id, None)

    task.add_done_callback(remove_task)


# ==========================================
# CORS
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://krikbuzz-live-frontend-ten.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==========================================
# AUTHENTICATION
# ==========================================

app.include_router(auth_router)


# ==========================================
# DATABASE STARTUP + AUTOMATIC MATCH
# ==========================================

@app.on_event("startup")
async def create_tables():

    # Create database tables
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()

    try:

        # Find existing demo match
        match = db.query(models.Match).filter(
            models.Match.id == DEMO_MATCH_ID
        ).first()

        # Create demo match if it does not exist
        if match is None:

            match = models.Match(
                id=DEMO_MATCH_ID,
                name="India vs Australia",
                team1="India",
                team2="Australia",
                status="live",
                current_score="0/0",
                overs=0.0,
                innings=1,
                wickets=0,
                batting_team="India",
                target=None,
                winner=None
            )

            db.add(match)
            db.commit()
            db.refresh(match)

            print("Demo match created successfully.")

        # Configure demo match
        match.name = "India vs Australia"
        match.team1 = "India"
        match.team2 = "Australia"

        match.status = "live"
        match.current_score = "0/0"
        match.overs = 0.0

        match.innings = 1
        match.wickets = 0
        match.batting_team = "India"

        match.target = None
        match.winner = None

        # Clear previous demo ball history
        db.query(models.Ball).filter(
            models.Ball.match_id == DEMO_MATCH_ID
        ).delete(synchronize_session=False)

        db.commit()

        # Synchronize PostgreSQL auto-increment sequence
        db.execute(text("""
            SELECT setval(
                pg_get_serial_sequence('matches', 'id'),
                GREATEST(
                    (SELECT COALESCE(MAX(id), 1) FROM matches),
                    1
                ),
                true
            )
        """))

        db.commit()

        print("================================")
        print("KRIKBUZZ LIVE AUTOMATIC STARTUP")
        print("================================")
        print("Database: Neon PostgreSQL")
        print("Match:", match.name)
        print("Match ID:", match.id)
        print("Status:", match.status)
        print("================================")

    except Exception as error:
        db.rollback()
        print("DATABASE STARTUP ERROR:", repr(error))
        raise

    finally:
        db.close()

    # Start automatic continuous simulator
    launch_demo_simulator(DEMO_MATCH_ID)


# ==========================================
# REQUEST MODELS
# ==========================================

class BallCreate(BaseModel):
    over_number: int = Field(ge=0)
    ball_number: int = Field(ge=1, le=6)
    runs: int = Field(ge=0)
    commentary: str
    is_wicket: bool = False


class AIQuestion(BaseModel):
    question: str = Field(min_length=2, max_length=500)


class ChatCreate(BaseModel):
    message: str = Field(min_length=1, max_length=500)


class PredictionCreate(BaseModel):
    predicted_runs: str = Field(min_length=1, max_length=20)


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/")
def home():
    return {
        "message": "Welcome to Krikbuzz Live API",
        "project": "Krikbuzz Live",
        "version": "2.2.0"
    }


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/db-health")
def database_health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        return {"database": "connected"}

    except Exception as error:
        print("DATABASE ERROR:", repr(error))

        raise HTTPException(
            status_code=503,
            detail="Database connection failed"
        )


# ==========================================
# MATCH RESPONSE HELPER
# ==========================================

def match_response(match, db):

    innings_scores = {}

    for innings_number in (1, 2):

        runs = db.query(
            func.coalesce(func.sum(models.Ball.runs), 0)
        ).filter(
            models.Ball.match_id == match.id,
            models.Ball.innings == innings_number
        ).scalar()

        wickets = db.query(
            func.count(models.Ball.id)
        ).filter(
            models.Ball.match_id == match.id,
            models.Ball.innings == innings_number,
            models.Ball.is_wicket.is_(True)
        ).scalar()

        innings_scores[str(innings_number)] = {
            "runs": int(runs or 0),
            "wickets": int(wickets or 0)
        }

    return {
        "id": match.id,
        "name": match.name,
        "team1": match.team1,
        "team2": match.team2,
        "status": match.status,
        "current_score": match.current_score,
        "overs": match.overs,
        "innings": match.innings,
        "wickets": match.wickets,
        "batting_team": match.batting_team,
        "target": match.target,
        "winner": match.winner,
        "innings_scores": innings_scores
    }


# ==========================================
# GET ALL MATCHES
# ==========================================

@app.get("/api/matches")
def get_matches(db: Session = Depends(get_db)):

    matches = db.query(models.Match).all()

    return [
        match_response(match, db)
        for match in matches
    ]


# ==========================================
# GET SINGLE MATCH
# ==========================================

@app.get("/api/matches/{match_id}")
def get_match(
    match_id: int,
    db: Session = Depends(get_db)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    return match_response(match, db)


# ==========================================
# CREATE / GET DEMO MATCH
# ==========================================

@app.post("/api/matches/demo")
def create_demo_match(db: Session = Depends(get_db)):

    match = db.query(models.Match).filter(
        models.Match.id == DEMO_MATCH_ID
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail=f"Demo match ID {DEMO_MATCH_ID} not found"
        )

    return {
        "message": "Demo match is configured",
        "match_id": match.id,
        "name": match.name,
        "status": match.status
    }


# ==========================================
# ADD BALL MANUALLY
# ==========================================

@app.post("/api/matches/{match_id}/balls")
async def add_ball(
    match_id: int,
    data: BallCreate,
    db: Session = Depends(get_db)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    if match.status != "live":
        raise HTTPException(
            status_code=400,
            detail="Match is not live"
        )

    innings = match.innings or 1

    balls_before = db.query(
        func.count(models.Ball.id)
    ).filter(
        models.Ball.match_id == match_id,
        models.Ball.innings == innings
    ).scalar() or 0

    if balls_before >= 120:
        raise HTTPException(
            status_code=400,
            detail="This innings has completed 20 overs"
        )

    if data.is_wicket and data.runs != 0:
        raise HTTPException(
            status_code=400,
            detail=(
                "For this simplified API, a wicket must have zero runs"
            )
        )

    last_ball = db.query(models.Ball).filter(
        models.Ball.match_id == match_id
    ).order_by(
        models.Ball.seq.desc()
    ).first()

    next_seq = last_ball.seq + 1 if last_ball else 1

    ball = models.Ball(
        match_id=match_id,
        seq=next_seq,
        innings=innings,
        over_number=balls_before // 6,
        ball_number=(balls_before % 6) + 1,
        runs=data.runs,
        is_wicket=data.is_wicket,
        commentary=data.commentary
    )

    db.add(ball)
    db.flush()

    total_runs = db.query(
        func.coalesce(func.sum(models.Ball.runs), 0)
    ).filter(
        models.Ball.match_id == match_id,
        models.Ball.innings == innings
    ).scalar()

    total_wickets = db.query(
        func.count(models.Ball.id)
    ).filter(
        models.Ball.match_id == match_id,
        models.Ball.innings == innings,
        models.Ball.is_wicket.is_(True)
    ).scalar()

    total_balls = balls_before + 1

    completed_overs = total_balls // 6
    remaining_balls = total_balls % 6

    match.current_score = f"{total_runs}/{total_wickets}"
    match.wickets = total_wickets
    match.overs = float(
        f"{completed_overs}.{remaining_balls}"
    )

    db.commit()
    db.refresh(ball)

    event = {
        "type": "ball",
        "seq": ball.seq,
        "innings": ball.innings,
        "over_number": ball.over_number,
        "ball_number": ball.ball_number,
        "runs": ball.runs,
        "is_wicket": ball.is_wicket,
        "commentary": ball.commentary,
        "current_score": match.current_score,
        "overs": match.overs,
        "wickets": match.wickets
    }

    await manager.broadcast(event, match_id)

    return {
        "message": "Ball added successfully",
        **event
    }


# ==========================================
# BALL HISTORY
# ==========================================

@app.get("/api/matches/{match_id}/balls")
def get_match_balls(
    match_id: int,
    since: int = 0,
    db: Session = Depends(get_db)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    balls = db.query(models.Ball).filter(
        models.Ball.match_id == match_id,
        models.Ball.seq > since
    ).order_by(
        models.Ball.seq.asc()
    ).all()

    return [
        {
            "seq": ball.seq,
            "innings": ball.innings,
            "over_number": ball.over_number,
            "ball_number": ball.ball_number,
            "runs": ball.runs,
            "is_wicket": ball.is_wicket,
            "commentary": ball.commentary
        }
        for ball in balls
    ]


# ==========================================
# FAN CHAT - GET MESSAGES
# ==========================================

@app.get("/api/chat/{match_id}")
def get_chat_messages(
    match_id: int,
    db: Session = Depends(get_db)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    messages = db.query(models.ChatMessage).filter(
        models.ChatMessage.match_id == match_id
    ).order_by(
        models.ChatMessage.created_at.desc()
    ).limit(50).all()

    messages.reverse()

    result = []

    for chat in messages:

        user = db.query(models.User).filter(
            models.User.id == chat.user_id
        ).first()

        result.append({
            "id": chat.id,
            "match_id": match_id,
            "username": user.username if user else "Fan",
            "message": chat.message,
            "created_at": (
                chat.created_at.isoformat()
                if chat.created_at else None
            )
        })

    return result


# ==========================================
# FAN CHAT - SEND MESSAGE WITH AI MODERATION
# ==========================================

@app.post("/api/chat/{match_id}")
async def send_chat_message(
    match_id: int,
    data: ChatCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    message_text = data.message.strip()

    if not message_text:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty"
        )

    # AI CHAT MODERATION
    try:
        is_allowed = await moderate_chat_message(message_text)

    except Exception as error:
        print("AI CHAT MODERATION ERROR:", repr(error))

        raise HTTPException(
            status_code=503,
            detail=(
                "AI moderation is temporarily unavailable. "
                "Please try again."
            )
        )

    if not is_allowed:
        raise HTTPException(
            status_code=400,
            detail=(
                "Message blocked by AI moderation. "
                "Please keep the chat respectful."
            )
        )

    # SAVE APPROVED MESSAGE
    try:
        chat = models.ChatMessage(
            user_id=current_user.id,
            match_id=match_id,
            message=message_text
        )

        db.add(chat)
        db.commit()
        db.refresh(chat)

    except Exception as error:
        db.rollback()
        print("CHAT DATABASE ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not save chat message"
        )

    # BROADCAST APPROVED MESSAGE
    response = {
        "type": "chat",
        "id": chat.id,
        "match_id": match_id,
        "username": current_user.username,
        "message": chat.message,
        "created_at": (
            chat.created_at.isoformat()
            if chat.created_at else None
        )
    }

    await manager.broadcast(response, match_id)

    return response


# ==========================================
# SIMULATOR START
# ==========================================

@app.post("/api/matches/{match_id}/simulator/start")
async def start_simulator(
    match_id: int,
    db: Session = Depends(get_db)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    existing_task = active_simulators.get(match_id)

    if existing_task and not existing_task.done():
        return {
            "message": "Simulator is already running",
            "match_id": match_id
        }

    if match.status != "live":
        raise HTTPException(
            status_code=400,
            detail="Match is not live"
        )

    if match_id == DEMO_MATCH_ID:
        launch_demo_simulator(match_id)

    else:
        task = asyncio.create_task(
            simulate_match(match_id)
        )

        active_simulators[match_id] = task

        def remove_task(completed_task):
            if active_simulators.get(match_id) is completed_task:
                active_simulators.pop(match_id, None)

        task.add_done_callback(remove_task)

    return {
        "message": "Simulator started",
        "match_id": match_id
    }


# ==========================================
# SIMULATOR STOP
# ==========================================

@app.post("/api/matches/{match_id}/simulator/stop")
async def stop_simulator(match_id: int):

    task = active_simulators.get(match_id)

    if not task or task.done():
        active_simulators.pop(match_id, None)

        return {
            "message": "Simulator is not running",
            "match_id": match_id
        }

    task.cancel()

    try:
        await task
    except asyncio.CancelledError:
        pass

    active_simulators.pop(match_id, None)

    return {
        "message": "Simulator stopped",
        "match_id": match_id
    }


# ==========================================
# WEBSOCKET - BALLS + FAN CHAT
# ==========================================

@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    matchId: int,
    since: int = 0
):

    db = next(get_db())

    try:
        match = db.query(models.Match).filter(
            models.Match.id == matchId
        ).first()

        if not match:
            await websocket.close(code=1008)
            return

        await manager.connect(websocket, matchId)

        balls = db.query(models.Ball).filter(
            models.Ball.match_id == matchId,
            models.Ball.seq > since
        ).order_by(
            models.Ball.seq.asc()
        ).all()

        for ball in balls:
            await websocket.send_json({
                "type": "ball",
                "seq": ball.seq,
                "innings": ball.innings,
                "over_number": ball.over_number,
                "ball_number": ball.ball_number,
                "runs": ball.runs,
                "is_wicket": ball.is_wicket,
                "commentary": ball.commentary
            })

        chats = db.query(models.ChatMessage).filter(
            models.ChatMessage.match_id == matchId
        ).order_by(
            models.ChatMessage.created_at.desc()
        ).limit(50).all()

        chats.reverse()

        for chat in chats:
            user = db.query(models.User).filter(
                models.User.id == chat.user_id
            ).first()

            await websocket.send_json({
                "type": "chat",
                "id": chat.id,
                "match_id": matchId,
                "username": user.username if user else "Fan",
                "message": chat.message,
                "created_at": (
                    chat.created_at.isoformat()
                    if chat.created_at else None
                )
            })

        while True:
            await websocket.receive_text()

    except WebSocketDisconnect:
        manager.disconnect(websocket, matchId)

    except Exception as error:
        print("WebSocket error:", repr(error))
        manager.disconnect(websocket, matchId)

    finally:
        db.close()


# ==========================================
# PREDICTIONS - SUBMIT
# ==========================================

@app.post("/api/predictions/{match_id}")
def submit_prediction(
    match_id: int,
    data: PredictionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    prediction_value = data.predicted_runs.strip()

    if not prediction_value:
        raise HTTPException(
            status_code=400,
            detail="Prediction cannot be empty"
        )

    new_prediction = models.Prediction(
        user_id=current_user.id,
        match_id=match_id,
        predicted_runs=prediction_value
    )

    try:
        db.add(new_prediction)
        db.commit()
        db.refresh(new_prediction)

        return {
            "status": "success",
            "message": "Prediction submitted successfully",
            "prediction": {
                "id": new_prediction.id,
                "user_id": new_prediction.user_id,
                "match_id": new_prediction.match_id,
                "predicted_runs": new_prediction.predicted_runs,
                "created_at": (
                    new_prediction.created_at.isoformat()
                    if new_prediction.created_at else None
                )
            }
        }

    except Exception as error:
        db.rollback()
        print("PREDICTION SAVE ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="Could not save prediction"
        )


# ==========================================
# PREDICTIONS - GET ALL
# ==========================================

@app.get("/api/predictions/{match_id}")
def get_predictions(
    match_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    predictions = db.query(models.Prediction).filter(
        models.Prediction.match_id == match_id
    ).order_by(
        models.Prediction.created_at.desc()
    ).all()

    result = []

    for prediction in predictions:
        user = db.query(models.User).filter(
            models.User.id == prediction.user_id
        ).first()

        result.append({
            "id": prediction.id,
            "user_id": prediction.user_id,
            "username": user.username if user else "Fan",
            "predicted_runs": prediction.predicted_runs,
            "created_at": (
                prediction.created_at.isoformat()
                if prediction.created_at else None
            )
        })

    return {
        "status": "success",
        "total_predictions": len(result),
        "predictions": result
    }


# ==========================================
# LEADERBOARD
# ==========================================

@app.get("/api/leaderboard")
def get_leaderboard(
    db: Session = Depends(get_db)
):

    users = db.query(models.User).all()

    leaderboard = []

    for user in users:
        prediction_count = db.query(
            func.count(models.Prediction.id)
        ).filter(
            models.Prediction.user_id == user.id
        ).scalar() or 0

        chat_count = db.query(
            func.count(models.ChatMessage.id)
        ).filter(
            models.ChatMessage.user_id == user.id
        ).scalar() or 0

        prediction_points = prediction_count * 10
        chat_points = chat_count * 2

        total_points = prediction_points + chat_points

        leaderboard.append({
            "user_id": user.id,
            "username": user.username,
            "prediction_count": prediction_count,
            "chat_count": chat_count,
            "prediction_points": prediction_points,
            "chat_points": chat_points,
            "total_points": total_points
        })

    leaderboard.sort(
        key=lambda player: (
            player["total_points"],
            player["prediction_count"],
            player["chat_count"]
        ),
        reverse=True
    )

    for index, player in enumerate(leaderboard):
        player["rank"] = index + 1

    return {
        "status": "success",
        "total_players": len(leaderboard),
        "leaderboard": leaderboard
    }


# ==========================================
# GEMINI AI STATUS
# ==========================================

@app.get("/api/ai/status")
def gemini_status():

    return {
        "configured": is_gemini_configured()
    }


# ==========================================
# GEMINI AI TEST
# ==========================================

@app.post("/api/ai/test")
async def test_gemini(data: AIQuestion):

    if not is_gemini_configured():
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is missing from backend .env"
        )

    try:
        answer = await ask_gemini(data.question)

        return {
            "status": "success",
            "question": data.question,
            "answer": answer
        }

    except Exception as error:
        print("GEMINI ERROR:", repr(error))

        raise HTTPException(
            status_code=502,
            detail="Gemini request failed. Check backend terminal."
        )


# ==========================================
# CREATE WEBSOCKET TEST MATCH
# ==========================================

@app.post("/api/matches/test")
def create_test_match(db: Session = Depends(get_db)):

    match = models.Match(
        name="WebSocket Test Match",
        team1="India",
        team2="Australia",
        status="live",
        current_score="0/0",
        overs=0.0,
        innings=1,
        wickets=0,
        batting_team="India",
        target=None,
        winner=None
    )

    db.add(match)
    db.commit()
    db.refresh(match)

    return {
        "message": "WebSocket test match created successfully",
        "match_id": match.id
    }


# ==========================================
# ASK THE MATCH - LIVE CRICKET AI
# ==========================================

@app.post("/api/ai/ask/{match_id}")
async def ask_match(
    match_id: int,
    data: AIQuestion,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):

    if not is_gemini_configured():
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured"
        )

    match = db.query(models.Match).filter(
        models.Match.id == match_id
    ).first()

    if not match:
        raise HTTPException(
            status_code=404,
            detail="Match not found"
        )

    recent_balls = db.query(models.Ball).filter(
        models.Ball.match_id == match_id
    ).order_by(
        models.Ball.seq.desc()
    ).limit(12).all()

    recent_balls.reverse()

    ball_details = []

    for ball in recent_balls:
        ball_details.append(
            f"Over {ball.over_number}.{ball.ball_number}: "
            f"{ball.runs} runs, "
            f"Wicket: {ball.is_wicket}, "
            f"Commentary: {ball.commentary}"
        )

    ball_context = (
        "\n".join(ball_details)
        if ball_details
        else "No ball history available yet."
    )

    prompt = f"""
You are Krikbuzz Live's expert cricket match assistant.

Answer the user's question using the live match information below.

MATCH INFORMATION:
Match: {match.name}
Team 1: {match.team1}
Team 2: {match.team2}
Status: {match.status}
Current Score: {match.current_score}
Overs: {match.overs}
Innings: {match.innings}
Batting Team: {match.batting_team}
Wickets: {match.wickets}
Target: {match.target}
Winner: {match.winner}

RECENT BALL-BY-BALL DETAILS:
{ball_context}

USER QUESTION:
{data.question}

INSTRUCTIONS:
- Give a clear and useful cricket-focused answer.
- Use the supplied match information.
- Never invent scores, players, events, or statistics.
- If information is unavailable, say so clearly.
- Keep the answer concise and easy to understand.
- If asked for a prediction, explain that it is an estimate, not a certainty.
"""

    try:
        answer = await ask_gemini(prompt)

        return {
            "status": "success",
            "match_id": match_id,
            "question": data.question,
            "answer": answer
        }

    except Exception as error:
        print("ASK THE MATCH ERROR:", repr(error))

        raise HTTPException(
            status_code=502,
            detail=(
                "AI assistant is temporarily unavailable. Please try again."
            )
        )
