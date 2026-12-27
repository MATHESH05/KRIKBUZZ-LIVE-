
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    ForeignKey,
    DateTime,
    Text,
    Float,
    UniqueConstraint
)
from sqlalchemy.sql import func

from database import Base


# ==========================================
# USER MODEL
# ==========================================

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    username = Column(String(50), unique=True, nullable=False)
    email = Column(String(120), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), default="fan")


# ==========================================
# MATCH MODEL
# ==========================================

class Match(Base):
    __tablename__ = "matches"

    id = Column(Integer, primary_key=True, index=True)

    name = Column(String(150), nullable=False)
    team1 = Column(String(100), nullable=False)
    team2 = Column(String(100), nullable=False)

    status = Column(String(30), default="live")
    current_score = Column(String(30), default="0/0")
    overs = Column(Float, default=0.0)

    # Match innings information
    innings = Column(Integer, default=1, nullable=False)
    wickets = Column(Integer, default=0, nullable=False)

    batting_team = Column(String(100), nullable=True)
    target = Column(Integer, nullable=True)
    winner = Column(String(100), nullable=True)


# ==========================================
# BALL MODEL
# ==========================================

class Ball(Base):
    __tablename__ = "balls"

    id = Column(Integer, primary_key=True, index=True)

    match_id = Column(
        Integer,
        ForeignKey("matches.id"),
        nullable=False
    )

    seq = Column(Integer, nullable=False)

    # IMPORTANT: Each ball belongs to an innings
    innings = Column(Integer, default=1, nullable=False)

    over_number = Column(Integer, nullable=False)
    ball_number = Column(Integer, nullable=False)

    runs = Column(Integer, default=0)
    commentary = Column(Text, nullable=True)

    is_wicket = Column(Boolean, default=False, nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "match_id",
            "seq",
            name="uq_match_ball_seq"
        ),
    )


# ==========================================
# PREDICTION MODEL
# ==========================================

class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False
    )

    match_id = Column(
        Integer,
        ForeignKey("matches.id"),
        nullable=False
    )

    predicted_runs = Column(String(20), nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )


# ==========================================
# FAN CHAT MODEL
# ==========================================

class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False
    )

    match_id = Column(
        Integer,
        ForeignKey("matches.id"),
        nullable=False
    )

    message = Column(Text, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )
