from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import IST
from app.core.deps import get_current_admin, get_current_student
from app.database import get_db
from app.models.admin_user import AdminUser
from app.models.student import Student
from app.models.voting import MealSuggestion, MenuOption, MenuPoll, MenuVote
from app.schemas.voting import (
    MealSuggestionCreateRequest,
    MealSuggestionResponse,
    MenuPollCreateRequest,
    MenuPollResponse,
    MenuVoteRequest,
    MenuVoteResponse,
    PollOptionResult,
    PollResultsResponse,
)

router = APIRouter(prefix="/polls", tags=["Menu Voting & Suggestions"])


@router.post(
    "",
    response_model=MenuPollResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_poll_endpoint(
    payload: MenuPollCreateRequest,
    _: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    poll = MenuPoll(
        title=payload.title.strip(),
        description=payload.description,
        week_start_date=payload.week_start_date,
        voting_deadline=payload.voting_deadline,
        is_active=True,
    )
    db.add(poll)
    db.flush()

    for opt in payload.options:
        db.add(
            MenuOption(
                poll_id=poll.id,
                meal_id=opt.meal_id,
                option_name=opt.option_name.strip(),
                meal_type=opt.meal_type,
            )
        )

    db.commit()
    return db.scalar(
        select(MenuPoll)
        .options(selectinload(MenuPoll.options))
        .where(MenuPoll.id == poll.id)
    )


@router.get("", response_model=list[MenuPollResponse])
def list_polls_endpoint(
    is_active: bool | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(MenuPoll).options(selectinload(MenuPoll.options))
    if is_active is not None:
        stmt = stmt.where(MenuPoll.is_active == is_active)
    stmt = stmt.order_by(MenuPoll.id.desc()).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


@router.post(
    "/{poll_id}/vote",
    response_model=MenuVoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def vote_in_poll_endpoint(
    poll_id: int,
    payload: MenuVoteRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    poll = db.get(MenuPoll, poll_id)
    if poll is None or not poll.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active menu poll not found.",
        )

    now = datetime.now(IST)
    deadline = (
        poll.voting_deadline.replace(tzinfo=IST)
        if poll.voting_deadline.tzinfo is None
        else poll.voting_deadline
    )
    if now > deadline:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voting deadline has passed for this poll.",
        )

    option = db.get(MenuOption, payload.option_id)
    if option is None or option.poll_id != poll.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Menu option not found in this poll.",
        )

    existing_vote = db.scalar(
        select(MenuVote).where(
            MenuVote.poll_id == poll.id,
            MenuVote.student_id == current_student.id,
        )
    )
    if existing_vote is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already voted in this poll.",
        )

    vote = MenuVote(
        poll_id=poll.id,
        option_id=option.id,
        student_id=current_student.id,
    )
    db.add(vote)
    db.commit()
    db.refresh(vote)
    return vote


@router.get("/{poll_id}/results", response_model=PollResultsResponse)
def get_poll_results_endpoint(poll_id: int, db: Session = Depends(get_db)):
    poll = db.scalar(
        select(MenuPoll)
        .options(selectinload(MenuPoll.options))
        .where(MenuPoll.id == poll_id)
    )
    if poll is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Menu poll not found.",
        )

    counts = dict(
        db.execute(
            select(MenuVote.option_id, func.count(MenuVote.id))
            .where(MenuVote.poll_id == poll.id)
            .group_by(MenuVote.option_id)
        ).all()
    )
    results = [
        PollOptionResult(
            option_id=opt.id,
            option_name=opt.option_name,
            meal_type=opt.meal_type,
            vote_count=int(counts.get(opt.id, 0)),
        )
        for opt in poll.options
    ]
    total_votes = sum(r.vote_count for r in results)
    return PollResultsResponse(
        poll_id=poll.id,
        title=poll.title,
        total_votes=total_votes,
        results=results,
    )


@router.post(
    "/suggestions",
    response_model=MealSuggestionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_meal_suggestion_endpoint(
    payload: MealSuggestionCreateRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    suggestion = MealSuggestion(
        student_id=current_student.id,
        dish_name=payload.dish_name.strip(),
        meal_type=payload.meal_type,
        description=payload.description,
        status="pending",
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    return suggestion


@router.get("/suggestions", response_model=list[MealSuggestionResponse])
def list_meal_suggestions_endpoint(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = (
        select(MealSuggestion)
        .order_by(MealSuggestion.created_at.desc(), MealSuggestion.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())
