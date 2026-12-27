import asyncio
import random

from sqlalchemy import func

from database import SessionLocal
import models

from websocket_manager import manager
from gemini_service import ask_gemini, is_gemini_configured


TOTAL_OVERS = 20
BALLS_PER_OVER = 6
MAX_WICKETS = 10
BALL_INTERVAL = 3


ai_tasks = set()


def get_score(db, match_id, innings):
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
        models.Ball.is_wicket == True
    ).scalar()

    total_balls = db.query(
        func.count(models.Ball.id)
    ).filter(
        models.Ball.match_id == match_id,
        models.Ball.innings == innings
    ).scalar()

    return int(total_runs or 0), int(total_wickets or 0), int(total_balls or 0)


def make_local_commentary(runs, is_wicket):
    if is_wicket:
        return "OUT! The batter is dismissed. A big moment in the match!"

    commentary = {
        0: "No run. Excellent delivery from the bowler.",
        1: "Quick single taken. Good running between the wickets.",
        2: "Two runs added to the scoreboard.",
        3: "Excellent running! Three runs completed.",
        4: "FOUR! Beautifully timed shot to the boundary.",
        6: "SIX! That's a massive hit over the boundary!"
    }

    return commentary.get(runs, f"{runs} runs scored.")


async def generate_ai_commentary(match_id, event):
    try:
        if not is_gemini_configured():
            return

        prompt = (
            "You are a professional cricket commentator. "
            "Write one exciting, natural sentence for this event. "
            "Do not invent player names or facts.\n"
            f"Match: {event['match_name']}\n"
            f"Innings: {event['innings']}\n"
            f"Batting team: {event['batting_team']}\n"
            f"Score: {event['score']}\n"
            f"Overs: {event['overs']}\n"
            f"Latest ball: {event['runs']} runs, "
            f"Wicket: {event['is_wicket']}\n"
        )

        answer = await ask_gemini(prompt)

        if answer and answer.strip():
            await manager.broadcast(
                {
                    "type": "ai_commentary",
                    "commentary": answer.strip(),
                    "seq": event["seq"]
                },
                match_id
            )

    except asyncio.CancelledError:
        raise

    except Exception as error:
        print("AI commentary error:", repr(error))


def schedule_ai_commentary(match_id, event):
    task = asyncio.create_task(
        generate_ai_commentary(match_id, event)
    )

    ai_tasks.add(task)
    task.add_done_callback(ai_tasks.discard)


async def simulate_match(match_id):

    print(f"Starting T20 simulator for match {match_id}")

    try:
        while True:

            db = SessionLocal()

            try:
                match = db.query(models.Match).filter(
                    models.Match.id == match_id
                ).first()

                if not match or match.status != "live":
                    print("Match is not live. Simulator stopped.")
                    return

                innings = match.innings or 1

                batting_team = (
                    match.batting_team
                    or (match.team1 if innings == 1 else match.team2)
                )

                runs_before, wickets_before, balls_before = get_score(
                    db,
                    match_id,
                    innings
                )

                if balls_before >= TOTAL_OVERS * BALLS_PER_OVER:
                    innings_finished = True
                elif wickets_before >= MAX_WICKETS:
                    innings_finished = True
                else:
                    innings_finished = False

                # Finish or change innings if necessary.
                if innings_finished:

                    if innings == 1:

                        match.target = runs_before + 1
                        match.innings = 2
                        match.batting_team = match.team2
                        match.current_score = "0/0"
                        match.overs = 0.0
                        match.wickets = 0

                        db.commit()

                        await manager.broadcast(
                            {
                                "type": "innings_break",
                                "innings": 2,
                                "batting_team": match.team2,
                                "target": match.target,
                                "message": (
                                    f"Innings complete! "
                                    f"{match.team2} need "
                                    f"{match.target} runs to win."
                                )
                            },
                            match_id
                        )

                        print(
                            f"Innings 1 complete. "
                            f"Target: {match.target}"
                        )

                        await asyncio.sleep(BALL_INTERVAL)
                        continue

                    first_innings_runs = int(match.target or 1) - 1
                    second_innings_runs = runs_before

                    if second_innings_runs >= int(match.target or 1):
                        match.winner = match.team2

                    elif second_innings_runs == first_innings_runs:
                        match.winner = "Tie"

                    else:
                        match.winner = match.team1

                    match.status = "completed"
                    db.commit()

                    await manager.broadcast(
                        {
                            "type": "match_completed",
                            "status": "completed",
                            "winner": match.winner,
                            "message": (
                                "Match tied!"
                                if match.winner == "Tie"
                                else f"{match.winner} won the match!"
                            )
                        },
                        match_id
                    )

                    print("Match completed. Winner:", match.winner)
                    return

                # Decide the next ball.
                is_wicket = random.random() < 0.05

                if is_wicket:
                    runs = 0
                else:
                    runs = random.choices(
                        [0, 1, 2, 3, 4, 6],
                        weights=[25, 25, 12, 3, 22, 13],
                        k=1
                    )[0]

                next_seq = (
                    db.query(func.max(models.Ball.seq))
                    .filter(models.Ball.match_id == match_id)
                    .scalar()
                    or 0
                ) + 1

                over_number = balls_before // BALLS_PER_OVER
                ball_number = (balls_before % BALLS_PER_OVER) + 1

                commentary = make_local_commentary(
                    runs,
                    is_wicket
                )

                ball = models.Ball(
                    match_id=match_id,
                    seq=next_seq,
                    innings=innings,
                    over_number=over_number,
                    ball_number=ball_number,
                    runs=runs,
                    is_wicket=is_wicket,
                    commentary=commentary
                )

                db.add(ball)
                db.flush()

                total_runs = runs_before + runs
                total_wickets = wickets_before + (1 if is_wicket else 0)
                total_balls = balls_before + 1

                completed_overs = total_balls // 6
                remaining_balls = total_balls % 6

                match.current_score = (
                    f"{total_runs}/{total_wickets}"
                )

                match.wickets = total_wickets

                match.overs = float(
                    f"{completed_overs}.{remaining_balls}"
                )

                db.commit()

                event = {
                    "type": "ball",
                    "seq": next_seq,
                    "innings": innings,
                    "batting_team": batting_team,
                    "over_number": over_number,
                    "ball_number": ball_number,
                    "runs": runs,
                    "is_wicket": is_wicket,
                    "commentary": commentary,
                    "current_score": match.current_score,
                    "overs": match.overs,
                    "target": match.target
                }

                print(
                    f"Ball {next_seq}: "
                    f"{runs} runs | "
                    f"{match.current_score} | "
                    f"{match.overs} overs"
                )

                # Broadcast the committed ball.
                await manager.broadcast(event, match_id)

                # Generate AI commentary separately on boundaries.
                if runs in (4, 6) and not is_wicket:
                    schedule_ai_commentary(
                        match_id,
                        {
                            **event,
                            "match_name": match.name,
                            "score": match.current_score
                        }
                    )

                # End the second innings immediately if target is reached.
                if innings == 2 and total_runs >= int(match.target or 1):

                    match.winner = match.team2
                    match.status = "completed"
                    db.commit()

                    await manager.broadcast(
                        {
                            "type": "match_completed",
                            "status": "completed",
                            "winner": match.winner,
                            "message": f"{match.winner} won the match!"
                        },
                        match_id
                    )

                    print("Match completed. Winner:", match.winner)
                    return

            except asyncio.CancelledError:
                db.rollback()
                raise

            except Exception as error:
                db.rollback()
                print("Simulator error:", repr(error))
                await asyncio.sleep(2)

            finally:
                db.close()

            await asyncio.sleep(BALL_INTERVAL)

    except asyncio.CancelledError:
        print(f"Simulator stopped for match {match_id}")
        raise

    finally:
        print(f"Simulator task finished for match {match_id}")