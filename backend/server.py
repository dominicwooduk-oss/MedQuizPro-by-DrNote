from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File, Depends, Request
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import re
import aiofiles
from docx import Document
import io
from passlib.context import CryptContext
from jose import JWTError, jwt
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'mcq_app')]

# JWT Settings
SECRET_KEY = os.environ.get('SECRET_KEY', 'your-secret-key-change-in-production-' + str(uuid.uuid4()))
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_DAYS = 7

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Create the main app
app = FastAPI(title="MCQ Question Bank API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# ============== MODELS ==============

class UserCreate(BaseModel):
    email: str
    password: str
    name: str

class UserLogin(BaseModel):
    email: str
    password: str

class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: datetime

class Question(BaseModel):
    question_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    question_number: int
    question_text: str
    options: dict  # {"A": "...", "B": "...", "C": "...", "D": "...", "E": "..."}
    correct_answer: str  # "A", "B", "C", "D", or "E"
    explanation: Optional[str] = None

class QuestionBank(BaseModel):
    bank_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    specialty: str
    description: Optional[str] = None
    questions: List[Question] = []
    created_by: str  # user_id
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    question_count: int = 0

class QuestionBankCreate(BaseModel):
    name: str
    specialty: str
    description: Optional[str] = None

class QuizSettings(BaseModel):
    timer_mode: str  # "overall" or "per_question"
    overall_time_minutes: Optional[int] = None  # for overall timer
    per_question_seconds: Optional[int] = None  # for per-question timer
    question_count: Optional[int] = None  # number of questions to include

class QuizSession(BaseModel):
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    bank_id: str
    bank_name: str
    specialty: str
    questions: List[dict]  # Simplified question data
    answers: dict = {}  # {question_id: selected_answer}
    timer_mode: str
    time_limit: int  # in seconds
    started_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    completed_at: Optional[datetime] = None
    score: Optional[int] = None
    total_questions: int = 0

class QuizAnswer(BaseModel):
    question_id: str
    selected_answer: str

class ForumPost(BaseModel):
    post_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    user_name: str
    title: str
    content: str
    specialty: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    comments_count: int = 0

class ForumPostCreate(BaseModel):
    title: str
    content: str
    specialty: Optional[str] = None

class Comment(BaseModel):
    comment_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    post_id: str
    user_id: str
    user_name: str
    content: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class CommentCreate(BaseModel):
    content: str

class Advertisement(BaseModel):
    ad_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    content: str
    image_url: Optional[str] = None
    link: Optional[str] = None
    specialty: Optional[str] = None  # Target specialty
    active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

# ============== AUTH HELPERS ==============

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

async def get_current_user(request: Request) -> User:
    # Try cookie first, then Authorization header
    token = request.cookies.get("session_token")
    if not token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
    
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    # Check session in database
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    
    # Check expiry
    expires_at = session.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    
    # Get user
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    
    return User(**user)

# Optional auth - returns None if not authenticated
async def get_optional_user(request: Request) -> Optional[User]:
    try:
        return await get_current_user(request)
    except HTTPException:
        return None

# ============== DOCX PARSING ==============

def parse_docx_questions(file_content: bytes) -> tuple[List[Question], str]:
    """Parse a .docx file and extract questions and answers."""
    doc = Document(io.BytesIO(file_content))
    full_text = "\n".join([para.text for para in doc.paragraphs])
    
    questions = []
    errors = []
    
    # Split into questions and answers sections
    sections = re.split(r'SECTION\s*2\s*:\s*ANSWERS', full_text, flags=re.IGNORECASE)
    
    if len(sections) < 2:
        # Try alternative split
        sections = re.split(r'ANSWERS\s*AND\s*EXPLANATIONS', full_text, flags=re.IGNORECASE)
    
    questions_section = sections[0] if sections else full_text
    answers_section = sections[1] if len(sections) > 1 else ""
    
    # Parse answers first to create a lookup
    answer_lookup = {}
    explanation_lookup = {}
    
    # Pattern for answers: "Answer 1: B. Barrett's oesophagus"
    answer_pattern = r'Answer\s+(\d+)\s*:\s*([A-E])\.'
    answer_matches = re.finditer(answer_pattern, answers_section, re.IGNORECASE)
    
    for match in answer_matches:
        q_num = int(match.group(1))
        answer = match.group(2).upper()
        answer_lookup[q_num] = answer
        
        # Try to extract explanation (text after the answer until next answer)
        start = match.end()
        next_match = re.search(r'Answer\s+\d+\s*:', answers_section[start:], re.IGNORECASE)
        if next_match:
            explanation = answers_section[start:start + next_match.start()].strip()
        else:
            explanation = answers_section[start:start + 2000].strip()  # Limit explanation length
        explanation_lookup[q_num] = explanation
    
    # Parse questions
    # Pattern: "Question 1 (SBA)" followed by text and options A-E
    question_pattern = r'Question\s+(\d+)\s*(?:\(SBA\))?\s*(.*?)(?=Question\s+\d+|SECTION|$)'
    question_matches = re.finditer(question_pattern, questions_section, re.IGNORECASE | re.DOTALL)
    
    for match in question_matches:
        try:
            q_num = int(match.group(1))
            q_content = match.group(2).strip()
            
            # Extract options
            options = {}
            option_pattern = r'([A-E])\.\s*([^\n]+?)(?=[A-E]\.|$)'
            option_matches = re.finditer(option_pattern, q_content, re.DOTALL)
            
            for opt_match in option_matches:
                letter = opt_match.group(1).upper()
                text = opt_match.group(2).strip()
                options[letter] = text
            
            # Extract question text (before first option)
            first_option = re.search(r'[A-E]\.', q_content)
            if first_option:
                q_text = q_content[:first_option.start()].strip()
            else:
                q_text = q_content.strip()
            
            # Skip if we don't have options or question text
            if not options or not q_text:
                continue
            
            # Get correct answer
            correct_answer = answer_lookup.get(q_num, "A")  # Default to A if not found
            explanation = explanation_lookup.get(q_num, "")
            
            question = Question(
                question_number=q_num,
                question_text=q_text,
                options=options,
                correct_answer=correct_answer,
                explanation=explanation
            )
            questions.append(question)
            
        except Exception as e:
            errors.append(f"Error parsing question {q_num}: {str(e)}")
    
    error_msg = "; ".join(errors) if errors else ""
    return questions, error_msg

# ============== AUTH ROUTES ==============

@api_router.post("/auth/register")
async def register(user_data: UserCreate):
    """Register a new user with email and password."""
    # Check if user exists
    existing = await db.users.find_one({"email": user_data.email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Create user
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    hashed_password = get_password_hash(user_data.password)
    
    user_doc = {
        "user_id": user_id,
        "email": user_data.email,
        "name": user_data.name,
        "password": hashed_password,
        "picture": None,
        "created_at": datetime.now(timezone.utc)
    }
    
    await db.users.insert_one(user_doc)
    
    # Create session
    session_token = str(uuid.uuid4())
    session_doc = {
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS),
        "created_at": datetime.now(timezone.utc)
    }
    await db.user_sessions.insert_one(session_doc)
    
    response = JSONResponse(content={
        "user_id": user_id,
        "email": user_data.email,
        "name": user_data.name,
        "session_token": session_token
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=ACCESS_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        path="/"
    )
    return response

@api_router.post("/auth/login")
async def login(user_data: UserLogin):
    """Login with email and password."""
    user = await db.users.find_one({"email": user_data.email}, {"_id": 0})
    if not user or not verify_password(user_data.password, user.get("password", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    # Create session
    session_token = str(uuid.uuid4())
    session_doc = {
        "user_id": user["user_id"],
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS),
        "created_at": datetime.now(timezone.utc)
    }
    await db.user_sessions.insert_one(session_doc)
    
    response = JSONResponse(content={
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "picture": user.get("picture"),
        "session_token": session_token
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=ACCESS_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        path="/"
    )
    return response

@api_router.post("/auth/google-session")
async def google_session(request: Request):
    """Exchange Google OAuth session_id for our session."""
    body = await request.json()
    session_id = body.get("session_id")
    
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id required")
    
    # Call Emergent Auth to get user data
    async with httpx.AsyncClient() as client:
        response = await client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session_id")
        
        google_data = response.json()
    
    # Check if user exists
    user = await db.users.find_one({"email": google_data["email"]}, {"_id": 0})
    
    if user:
        user_id = user["user_id"]
        # Update user info
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": google_data["name"], "picture": google_data.get("picture")}}
        )
    else:
        # Create new user
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        user_doc = {
            "user_id": user_id,
            "email": google_data["email"],
            "name": google_data["name"],
            "picture": google_data.get("picture"),
            "password": None,  # Google users don't have password
            "created_at": datetime.now(timezone.utc)
        }
        await db.users.insert_one(user_doc)
    
    # Create our session
    session_token = str(uuid.uuid4())
    session_doc = {
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS),
        "created_at": datetime.now(timezone.utc)
    }
    await db.user_sessions.insert_one(session_doc)
    
    response = JSONResponse(content={
        "user_id": user_id,
        "email": google_data["email"],
        "name": google_data["name"],
        "picture": google_data.get("picture"),
        "session_token": session_token
    })
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=ACCESS_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        path="/"
    )
    return response

@api_router.get("/auth/me")
async def get_me(current_user: User = Depends(get_current_user)):
    """Get current user info."""
    return {
        "user_id": current_user.user_id,
        "email": current_user.email,
        "name": current_user.name,
        "picture": current_user.picture
    }

@api_router.post("/auth/logout")
async def logout(request: Request):
    """Logout and clear session."""
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    
    response = JSONResponse(content={"message": "Logged out"})
    response.delete_cookie(key="session_token", path="/")
    return response

# ============== QUESTION BANK ROUTES ==============

@api_router.post("/question-banks/upload")
async def upload_question_bank(
    file: UploadFile = File(...),
    name: str = "",
    specialty: str = "",
    description: str = "",
    current_user: User = Depends(get_current_user)
):
    """Upload a .docx file and create a question bank."""
    if not file.filename.endswith('.docx'):
        raise HTTPException(status_code=400, detail="Only .docx files are supported")
    
    # Read file content
    content = await file.read()
    
    # Parse questions
    questions, errors = parse_docx_questions(content)
    
    if not questions:
        raise HTTPException(status_code=400, detail=f"No questions found in file. {errors}")
    
    # Create question bank
    bank = QuestionBank(
        name=name or file.filename.replace('.docx', ''),
        specialty=specialty or "General",
        description=description,
        questions=questions,
        created_by=current_user.user_id,
        question_count=len(questions)
    )
    
    await db.question_banks.insert_one(bank.dict())
    
    return {
        "bank_id": bank.bank_id,
        "name": bank.name,
        "specialty": bank.specialty,
        "question_count": len(questions),
        "parsing_errors": errors if errors else None
    }

@api_router.get("/question-banks")
async def get_question_banks(current_user: User = Depends(get_current_user)):
    """Get all question banks for the current user."""
    banks = await db.question_banks.find(
        {"created_by": current_user.user_id},
        {"_id": 0, "questions": 0}  # Exclude questions for list view
    ).to_list(100)
    return banks

@api_router.get("/question-banks/all")
async def get_all_question_banks(current_user: User = Depends(get_current_user)):
    """Get all question banks (for community access)."""
    banks = await db.question_banks.find(
        {},
        {"_id": 0, "questions": 0}
    ).to_list(100)
    return banks

@api_router.get("/question-banks/{bank_id}")
async def get_question_bank(bank_id: str, current_user: User = Depends(get_current_user)):
    """Get a specific question bank with questions."""
    bank = await db.question_banks.find_one({"bank_id": bank_id}, {"_id": 0})
    if not bank:
        raise HTTPException(status_code=404, detail="Question bank not found")
    return bank

@api_router.delete("/question-banks/{bank_id}")
async def delete_question_bank(bank_id: str, current_user: User = Depends(get_current_user)):
    """Delete a question bank."""
    bank = await db.question_banks.find_one({"bank_id": bank_id}, {"_id": 0})
    if not bank:
        raise HTTPException(status_code=404, detail="Question bank not found")
    if bank["created_by"] != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    await db.question_banks.delete_one({"bank_id": bank_id})
    return {"message": "Question bank deleted"}

# ============== QUIZ ROUTES ==============

@api_router.post("/quiz/start")
async def start_quiz(
    bank_id: str,
    settings: QuizSettings,
    current_user: User = Depends(get_current_user)
):
    """Start a new quiz session."""
    bank = await db.question_banks.find_one({"bank_id": bank_id}, {"_id": 0})
    if not bank:
        raise HTTPException(status_code=404, detail="Question bank not found")
    
    # Select questions (random subset if specified)
    import random
    questions = bank["questions"]
    if settings.question_count and settings.question_count < len(questions):
        questions = random.sample(questions, settings.question_count)
    
    # Calculate time limit
    if settings.timer_mode == "overall":
        time_limit = (settings.overall_time_minutes or 30) * 60
    else:  # per_question
        time_limit = (settings.per_question_seconds or 60) * len(questions)
    
    # Create session with simplified question data (no answers)
    quiz_questions = []
    for q in questions:
        quiz_questions.append({
            "question_id": q["question_id"],
            "question_number": q["question_number"],
            "question_text": q["question_text"],
            "options": q["options"]
        })
    
    session = QuizSession(
        user_id=current_user.user_id,
        bank_id=bank_id,
        bank_name=bank["name"],
        specialty=bank["specialty"],
        questions=quiz_questions,
        timer_mode=settings.timer_mode,
        time_limit=time_limit,
        total_questions=len(quiz_questions)
    )
    
    await db.quiz_sessions.insert_one(session.dict())
    
    return {
        "session_id": session.session_id,
        "questions": quiz_questions,
        "timer_mode": session.timer_mode,
        "time_limit": session.time_limit,
        "per_question_seconds": settings.per_question_seconds if settings.timer_mode == "per_question" else None,
        "total_questions": session.total_questions
    }

@api_router.post("/quiz/{session_id}/answer")
async def submit_answer(
    session_id: str,
    answer: QuizAnswer,
    current_user: User = Depends(get_current_user)
):
    """Submit an answer for a question."""
    session = await db.quiz_sessions.find_one({"session_id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Quiz session not found")
    if session["user_id"] != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    if session.get("completed_at"):
        raise HTTPException(status_code=400, detail="Quiz already completed")
    
    # Update answer
    await db.quiz_sessions.update_one(
        {"session_id": session_id},
        {"$set": {f"answers.{answer.question_id}": answer.selected_answer}}
    )
    
    return {"message": "Answer saved"}

@api_router.post("/quiz/{session_id}/submit")
async def submit_quiz(
    session_id: str,
    current_user: User = Depends(get_current_user)
):
    """Submit quiz and get results."""
    session = await db.quiz_sessions.find_one({"session_id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Quiz session not found")
    if session["user_id"] != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    # Get question bank for correct answers
    bank = await db.question_banks.find_one({"bank_id": session["bank_id"]}, {"_id": 0})
    if not bank:
        raise HTTPException(status_code=404, detail="Question bank not found")
    
    # Create answer lookup
    correct_answers = {q["question_id"]: q for q in bank["questions"]}
    
    # Calculate score and build results
    user_answers = session.get("answers", {})
    score = 0
    results = []
    
    for q in session["questions"]:
        q_id = q["question_id"]
        correct_q = correct_answers.get(q_id, {})
        user_answer = user_answers.get(q_id)
        correct_answer = correct_q.get("correct_answer", "")
        is_correct = user_answer == correct_answer
        
        if is_correct:
            score += 1
        
        results.append({
            "question_id": q_id,
            "question_text": q["question_text"],
            "options": q["options"],
            "user_answer": user_answer,
            "correct_answer": correct_answer,
            "is_correct": is_correct,
            "explanation": correct_q.get("explanation", "")
        })
    
    # Update session
    completed_at = datetime.now(timezone.utc)
    await db.quiz_sessions.update_one(
        {"session_id": session_id},
        {"$set": {
            "completed_at": completed_at,
            "score": score
        }}
    )
    
    # Update leaderboard
    await update_leaderboard(
        current_user.user_id,
        current_user.name,
        session["specialty"],
        score,
        session["total_questions"]
    )
    
    return {
        "session_id": session_id,
        "score": score,
        "total_questions": session["total_questions"],
        "percentage": round((score / session["total_questions"]) * 100, 1) if session["total_questions"] > 0 else 0,
        "results": results
    }

@api_router.get("/quiz/history")
async def get_quiz_history(current_user: User = Depends(get_current_user)):
    """Get user's quiz history."""
    sessions = await db.quiz_sessions.find(
        {"user_id": current_user.user_id, "completed_at": {"$ne": None}},
        {"_id": 0, "questions": 0, "answers": 0}
    ).sort("completed_at", -1).to_list(50)
    return sessions

# ============== LEADERBOARD ==============

async def update_leaderboard(user_id: str, user_name: str, specialty: str, score: int, total: int):
    """Update user's leaderboard entry."""
    entry = await db.leaderboard.find_one(
        {"user_id": user_id, "specialty": specialty},
        {"_id": 0}
    )
    
    if entry:
        # Update existing entry
        new_total_score = entry["total_score"] + score
        new_total_questions = entry["total_questions"] + total
        new_quizzes = entry["quizzes_completed"] + 1
        
        await db.leaderboard.update_one(
            {"user_id": user_id, "specialty": specialty},
            {"$set": {
                "total_score": new_total_score,
                "total_questions": new_total_questions,
                "quizzes_completed": new_quizzes,
                "average_percentage": round((new_total_score / new_total_questions) * 100, 1),
                "last_quiz_at": datetime.now(timezone.utc)
            }}
        )
    else:
        # Create new entry
        await db.leaderboard.insert_one({
            "user_id": user_id,
            "user_name": user_name,
            "specialty": specialty,
            "total_score": score,
            "total_questions": total,
            "quizzes_completed": 1,
            "average_percentage": round((score / total) * 100, 1) if total > 0 else 0,
            "last_quiz_at": datetime.now(timezone.utc)
        })

@api_router.get("/leaderboard")
async def get_leaderboard(specialty: Optional[str] = None, current_user: User = Depends(get_current_user)):
    """Get leaderboard, optionally filtered by specialty."""
    query = {}
    if specialty:
        query["specialty"] = specialty
    
    entries = await db.leaderboard.find(
        query,
        {"_id": 0}
    ).sort("average_percentage", -1).to_list(100)
    
    # Add rank
    for i, entry in enumerate(entries):
        entry["rank"] = i + 1
    
    return entries

@api_router.get("/leaderboard/specialties")
async def get_leaderboard_specialties(current_user: User = Depends(get_current_user)):
    """Get list of specialties in leaderboard."""
    specialties = await db.leaderboard.distinct("specialty")
    return specialties

# ============== FORUM ROUTES ==============

@api_router.post("/forum/posts")
async def create_forum_post(
    post_data: ForumPostCreate,
    current_user: User = Depends(get_current_user)
):
    """Create a new forum post."""
    post = ForumPost(
        user_id=current_user.user_id,
        user_name=current_user.name,
        title=post_data.title,
        content=post_data.content,
        specialty=post_data.specialty
    )
    
    await db.forum_posts.insert_one(post.dict())
    return post.dict()

@api_router.get("/forum/posts")
async def get_forum_posts(
    specialty: Optional[str] = None,
    current_user: User = Depends(get_current_user)
):
    """Get forum posts, optionally filtered by specialty."""
    query = {}
    if specialty:
        query["specialty"] = specialty
    
    posts = await db.forum_posts.find(
        query,
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    return posts

@api_router.get("/forum/posts/{post_id}")
async def get_forum_post(post_id: str, current_user: User = Depends(get_current_user)):
    """Get a specific forum post with comments."""
    post = await db.forum_posts.find_one({"post_id": post_id}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    comments = await db.forum_comments.find(
        {"post_id": post_id},
        {"_id": 0}
    ).sort("created_at", 1).to_list(100)
    
    return {"post": post, "comments": comments}

@api_router.post("/forum/posts/{post_id}/comments")
async def create_comment(
    post_id: str,
    comment_data: CommentCreate,
    current_user: User = Depends(get_current_user)
):
    """Add a comment to a forum post."""
    post = await db.forum_posts.find_one({"post_id": post_id}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    comment = Comment(
        post_id=post_id,
        user_id=current_user.user_id,
        user_name=current_user.name,
        content=comment_data.content
    )
    
    await db.forum_comments.insert_one(comment.dict())
    await db.forum_posts.update_one(
        {"post_id": post_id},
        {"$inc": {"comments_count": 1}}
    )
    
    return comment.dict()

@api_router.delete("/forum/posts/{post_id}")
async def delete_forum_post(post_id: str, current_user: User = Depends(get_current_user)):
    """Delete a forum post."""
    post = await db.forum_posts.find_one({"post_id": post_id}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    if post["user_id"] != current_user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    await db.forum_posts.delete_one({"post_id": post_id})
    await db.forum_comments.delete_many({"post_id": post_id})
    return {"message": "Post deleted"}

# ============== ADVERTISEMENTS ==============

@api_router.get("/ads")
async def get_advertisements(specialty: Optional[str] = None):
    """Get active advertisements, optionally filtered by specialty."""
    query = {"active": True}
    if specialty:
        query["$or"] = [{"specialty": specialty}, {"specialty": None}]
    
    ads = await db.advertisements.find(
        query,
        {"_id": 0}
    ).to_list(10)
    return ads

@api_router.post("/ads")
async def create_advertisement(
    title: str,
    content: str,
    image_url: Optional[str] = None,
    link: Optional[str] = None,
    specialty: Optional[str] = None
):
    """Create a new advertisement (admin only in production)."""
    ad = Advertisement(
        title=title,
        content=content,
        image_url=image_url,
        link=link,
        specialty=specialty
    )
    await db.advertisements.insert_one(ad.dict())
    return ad.dict()

# ============== STATS ==============

@api_router.get("/stats")
async def get_user_stats(current_user: User = Depends(get_current_user)):
    """Get user statistics."""
    # Total quizzes
    total_quizzes = await db.quiz_sessions.count_documents({
        "user_id": current_user.user_id,
        "completed_at": {"$ne": None}
    })
    
    # Total questions answered
    pipeline = [
        {"$match": {"user_id": current_user.user_id, "completed_at": {"$ne": None}}},
        {"$group": {
            "_id": None,
            "total_questions": {"$sum": "$total_questions"},
            "total_score": {"$sum": "$score"}
        }}
    ]
    result = await db.quiz_sessions.aggregate(pipeline).to_list(1)
    
    total_questions = result[0]["total_questions"] if result else 0
    total_score = result[0]["total_score"] if result else 0
    
    # Specialty breakdown
    specialty_pipeline = [
        {"$match": {"user_id": current_user.user_id, "completed_at": {"$ne": None}}},
        {"$group": {
            "_id": "$specialty",
            "quizzes": {"$sum": 1},
            "questions": {"$sum": "$total_questions"},
            "score": {"$sum": "$score"}
        }}
    ]
    specialty_stats = await db.quiz_sessions.aggregate(specialty_pipeline).to_list(20)
    
    return {
        "total_quizzes": total_quizzes,
        "total_questions": total_questions,
        "total_correct": total_score,
        "overall_percentage": round((total_score / total_questions) * 100, 1) if total_questions > 0 else 0,
        "specialty_breakdown": [
            {
                "specialty": s["_id"],
                "quizzes": s["quizzes"],
                "questions": s["questions"],
                "score": s["score"],
                "percentage": round((s["score"] / s["questions"]) * 100, 1) if s["questions"] > 0 else 0
            }
            for s in specialty_stats
        ]
    }

# ============== HEALTH CHECK ==============

@api_router.get("/")
async def root():
    return {"message": "MCQ Question Bank API", "status": "healthy"}

@api_router.get("/health")
async def health():
    return {"status": "healthy", "timestamp": datetime.now(timezone.utc).isoformat()}

# ============== SUBSCRIPTION PLANS ==============

# Fixed subscription plans - NEVER accept prices from frontend
SUBSCRIPTION_PLANS = {
    "monthly": {
        "plan_id": "monthly",
        "name": "Monthly Subscription",
        "price": 2.99,
        "currency": "gbp",
        "interval": "month",
        "description": "Full access to all features - billed monthly"
    },
    "yearly": {
        "plan_id": "yearly", 
        "name": "Yearly Subscription",
        "price": 29.99,
        "currency": "gbp",
        "interval": "year",
        "description": "Full access to all features - billed yearly (save 16%)"
    }
}

# iOS/Android In-App Purchase product IDs
IAP_PRODUCT_IDS = {
    "monthly": "com.drnote.medquiz.monthly",
    "yearly": "com.drnote.medquiz.yearly"
}

class SubscriptionCheckoutRequest(BaseModel):
    plan_id: str  # "monthly" or "yearly"
    origin_url: str  # Frontend origin for redirect URLs

class SubscriptionStatusResponse(BaseModel):
    is_subscribed: bool
    plan_id: Optional[str] = None
    plan_name: Optional[str] = None
    expires_at: Optional[datetime] = None
    payment_method: Optional[str] = None  # "stripe" or "iap"

@api_router.get("/subscriptions/plans")
async def get_subscription_plans():
    """Get available subscription plans."""
    return {
        "plans": list(SUBSCRIPTION_PLANS.values()),
        "iap_product_ids": IAP_PRODUCT_IDS,
        "stripe_publishable_key": os.environ.get('STRIPE_PUBLISHABLE_KEY', '')
    }

@api_router.post("/subscriptions/checkout")
async def create_subscription_checkout(
    request_data: SubscriptionCheckoutRequest,
    http_request: Request,
    current_user: User = Depends(get_current_user)
):
    """Create a Stripe checkout session for subscription."""
    from emergentintegrations.payments.stripe.checkout import StripeCheckout, CheckoutSessionRequest
    
    # Validate plan
    if request_data.plan_id not in SUBSCRIPTION_PLANS:
        raise HTTPException(status_code=400, detail="Invalid subscription plan")
    
    plan = SUBSCRIPTION_PLANS[request_data.plan_id]
    
    # Get Stripe API key
    stripe_api_key = os.environ.get('STRIPE_API_KEY')
    if not stripe_api_key:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    
    # Build URLs from frontend origin
    origin_url = request_data.origin_url.rstrip('/')
    success_url = f"{origin_url}/subscription-success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin_url}/subscription"
    
    # Initialize Stripe
    host_url = str(http_request.base_url).rstrip('/')
    webhook_url = f"{host_url}api/webhook/stripe"
    stripe_checkout = StripeCheckout(api_key=stripe_api_key, webhook_url=webhook_url)
    
    # Create checkout session with custom amount
    checkout_request = CheckoutSessionRequest(
        amount=float(plan["price"]),
        currency=plan["currency"],
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={
            "user_id": current_user.user_id,
            "user_email": current_user.email,
            "plan_id": plan["plan_id"],
            "plan_name": plan["name"],
            "subscription_type": "subscription"
        }
    )
    
    session = await stripe_checkout.create_checkout_session(checkout_request)
    
    # Create payment transaction record
    transaction = {
        "transaction_id": str(uuid.uuid4()),
        "session_id": session.session_id,
        "user_id": current_user.user_id,
        "user_email": current_user.email,
        "plan_id": plan["plan_id"],
        "amount": plan["price"],
        "currency": plan["currency"],
        "payment_status": "pending",
        "payment_method": "stripe",
        "created_at": datetime.now(timezone.utc)
    }
    await db.payment_transactions.insert_one(transaction)
    
    return {
        "checkout_url": session.url,
        "session_id": session.session_id
    }

@api_router.get("/subscriptions/checkout/status/{session_id}")
async def get_checkout_status(
    session_id: str,
    current_user: User = Depends(get_current_user)
):
    """Get the status of a checkout session and update subscription if paid."""
    from emergentintegrations.payments.stripe.checkout import StripeCheckout
    
    stripe_api_key = os.environ.get('STRIPE_API_KEY')
    if not stripe_api_key:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    
    stripe_checkout = StripeCheckout(api_key=stripe_api_key, webhook_url="")
    
    try:
        status = await stripe_checkout.get_checkout_status(session_id)
        
        # Get transaction
        transaction = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        
        if transaction and status.payment_status == "paid" and transaction.get("payment_status") != "paid":
            # Update transaction
            await db.payment_transactions.update_one(
                {"session_id": session_id},
                {"$set": {
                    "payment_status": "paid",
                    "paid_at": datetime.now(timezone.utc)
                }}
            )
            
            # Calculate subscription expiry
            plan_id = status.metadata.get("plan_id", "monthly")
            if plan_id == "yearly":
                expires_at = datetime.now(timezone.utc) + timedelta(days=365)
            else:
                expires_at = datetime.now(timezone.utc) + timedelta(days=30)
            
            # Update user subscription
            await db.users.update_one(
                {"user_id": current_user.user_id},
                {"$set": {
                    "subscription": {
                        "plan_id": plan_id,
                        "plan_name": SUBSCRIPTION_PLANS.get(plan_id, {}).get("name", "Subscription"),
                        "is_active": True,
                        "payment_method": "stripe",
                        "stripe_session_id": session_id,
                        "subscribed_at": datetime.now(timezone.utc),
                        "expires_at": expires_at
                    }
                }}
            )
        
        return {
            "status": status.status,
            "payment_status": status.payment_status,
            "amount": status.amount_total / 100,  # Convert from cents
            "currency": status.currency,
            "metadata": status.metadata
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@api_router.get("/subscriptions/status")
async def get_subscription_status(current_user: User = Depends(get_current_user)):
    """Get current user's subscription status."""
    user = await db.users.find_one({"user_id": current_user.user_id}, {"_id": 0})
    
    if not user or not user.get("subscription"):
        return SubscriptionStatusResponse(is_subscribed=False)
    
    sub = user["subscription"]
    
    # Check if subscription is still valid
    expires_at = sub.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    
    is_active = sub.get("is_active", False)
    if expires_at:
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        is_active = is_active and expires_at > datetime.now(timezone.utc)
    
    return SubscriptionStatusResponse(
        is_subscribed=is_active,
        plan_id=sub.get("plan_id"),
        plan_name=sub.get("plan_name"),
        expires_at=expires_at,
        payment_method=sub.get("payment_method")
    )

@api_router.post("/subscriptions/iap/verify")
async def verify_iap_purchase(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Verify an In-App Purchase receipt from iOS or Android."""
    body = await request.json()
    receipt = body.get("receipt")
    product_id = body.get("product_id")
    platform = body.get("platform")  # "ios" or "android"
    
    if not receipt or not product_id or not platform:
        raise HTTPException(status_code=400, detail="Missing receipt, product_id, or platform")
    
    # Determine plan from product_id
    plan_id = None
    for pid, iap_id in IAP_PRODUCT_IDS.items():
        if iap_id == product_id:
            plan_id = pid
            break
    
    if not plan_id:
        raise HTTPException(status_code=400, detail="Invalid product_id")
    
    # In production, you would verify the receipt with Apple/Google servers
    # For now, we trust the receipt and activate the subscription
    # TODO: Add proper receipt validation for production
    
    # Calculate expiry
    if plan_id == "yearly":
        expires_at = datetime.now(timezone.utc) + timedelta(days=365)
    else:
        expires_at = datetime.now(timezone.utc) + timedelta(days=30)
    
    # Save transaction
    transaction = {
        "transaction_id": str(uuid.uuid4()),
        "user_id": current_user.user_id,
        "user_email": current_user.email,
        "plan_id": plan_id,
        "amount": SUBSCRIPTION_PLANS[plan_id]["price"],
        "currency": SUBSCRIPTION_PLANS[plan_id]["currency"],
        "payment_status": "paid",
        "payment_method": f"iap_{platform}",
        "receipt": receipt,
        "product_id": product_id,
        "created_at": datetime.now(timezone.utc),
        "paid_at": datetime.now(timezone.utc)
    }
    await db.payment_transactions.insert_one(transaction)
    
    # Update user subscription
    await db.users.update_one(
        {"user_id": current_user.user_id},
        {"$set": {
            "subscription": {
                "plan_id": plan_id,
                "plan_name": SUBSCRIPTION_PLANS[plan_id]["name"],
                "is_active": True,
                "payment_method": f"iap_{platform}",
                "product_id": product_id,
                "subscribed_at": datetime.now(timezone.utc),
                "expires_at": expires_at
            }
        }}
    )
    
    return {
        "success": True,
        "plan_id": plan_id,
        "expires_at": expires_at.isoformat()
    }

@api_router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    """Handle Stripe webhooks for subscription updates."""
    from emergentintegrations.payments.stripe.checkout import StripeCheckout
    
    stripe_api_key = os.environ.get('STRIPE_API_KEY')
    if not stripe_api_key:
        return {"status": "error", "message": "Stripe not configured"}
    
    try:
        body = await request.body()
        signature = request.headers.get("Stripe-Signature")
        
        stripe_checkout = StripeCheckout(api_key=stripe_api_key, webhook_url="")
        webhook_response = await stripe_checkout.handle_webhook(body, signature)
        
        # Update transaction if payment completed
        if webhook_response.payment_status == "paid":
            session_id = webhook_response.session_id
            
            # Update transaction
            await db.payment_transactions.update_one(
                {"session_id": session_id},
                {"$set": {
                    "payment_status": "paid",
                    "paid_at": datetime.now(timezone.utc)
                }}
            )
            
            # Get user_id from metadata and update subscription
            user_id = webhook_response.metadata.get("user_id")
            plan_id = webhook_response.metadata.get("plan_id", "monthly")
            
            if user_id:
                if plan_id == "yearly":
                    expires_at = datetime.now(timezone.utc) + timedelta(days=365)
                else:
                    expires_at = datetime.now(timezone.utc) + timedelta(days=30)
                
                await db.users.update_one(
                    {"user_id": user_id},
                    {"$set": {
                        "subscription": {
                            "plan_id": plan_id,
                            "plan_name": SUBSCRIPTION_PLANS.get(plan_id, {}).get("name", "Subscription"),
                            "is_active": True,
                            "payment_method": "stripe",
                            "stripe_session_id": session_id,
                            "subscribed_at": datetime.now(timezone.utc),
                            "expires_at": expires_at
                        }
                    }}
                )
        
        return {"status": "success", "event_type": webhook_response.event_type}
    except Exception as e:
        logger.error(f"Webhook error: {e}")
        return {"status": "error", "message": str(e)}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
