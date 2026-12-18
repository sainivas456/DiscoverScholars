
from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.responses import RedirectResponse, JSONResponse
from typing import Dict, List
import os, json, uuid, re
from datetime import datetime, timedelta
import jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from authlib.integrations.starlette_client import OAuth
from starlette.config import Config

from app.db.database import get_db
from app.db.models import User
from app.schemas import UserCreate, Token, TokenVerify, UserResponse, OnboardingUpdate


router = APIRouter()

# Load environment from .env file if it exists, otherwise use environment variables
try:
    config = Config('.env')
except:
    # Fallback to environment variables if .env file doesn't exist
    class EnvConfig:
        def __call__(self, key, default=None, cast=None):
            value = os.environ.get(key, default)
            if cast and value is not None:
                return cast(value)
            return value
    config = EnvConfig()

# JWT settings
SECRET_KEY = config('JWT_SECRET_KEY', default='your_secret_key_here')
ALGORITHM = config('ALGORITHM', default='HS256')
ACCESS_TOKEN_EXPIRE_MINUTES = config('ACCESS_TOKEN_EXPIRE_MINUTES', cast=int, default=30)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

# Password hashing
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Password validation regex patterns
PASSWORD_MIN_LENGTH = 8
PASSWORD_UPPERCASE_REGEX = re.compile(r'[A-Z]')
PASSWORD_LOWERCASE_REGEX = re.compile(r'[a-z]')
PASSWORD_NUMBER_REGEX = re.compile(r'[0-9]')
PASSWORD_SPECIAL_REGEX = re.compile(r'[!@#$%^&*(),.?":{}|<>]')

# ORCID OAuth settings - Referenced by orcid.py
ORCID_CLIENT_ID = config('ORCID_CLIENT_ID', default=os.environ.get("ORCID_CLIENT_ID", "APP-XXXXXXXXXXXXXXXXXX"))
ORCID_CLIENT_SECRET = config('ORCID_CLIENT_SECRET', default=os.environ.get("ORCID_CLIENT_SECRET", "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"))


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password.encode('utf-8')[:72].decode('utf-8', errors='ignore'), hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password.encode('utf-8')[:72].decode('utf-8', errors='ignore'))


def validate_password(password: str) -> Dict[str, bool]:
    """
    Validate password strength based on:
    - Minimum length
    - Contains uppercase letter
    - Contains lowercase letter
    - Contains number
    - Contains special character
    
    Returns a dictionary with validation results
    """
    validation = {
        "valid": True,
        "min_length": len(password) >= PASSWORD_MIN_LENGTH,
        "has_uppercase": bool(PASSWORD_UPPERCASE_REGEX.search(password)),
        "has_lowercase": bool(PASSWORD_LOWERCASE_REGEX.search(password)),
        "has_number": bool(PASSWORD_NUMBER_REGEX.search(password)),
        "has_special": bool(PASSWORD_SPECIAL_REGEX.search(password))
    }
    
    # Password is valid only if it meets all requirements
    validation["valid"] = all([
        validation["min_length"],
        validation["has_uppercase"],
        validation["has_lowercase"],
        validation["has_number"],
        validation["has_special"]
    ])
    
    return validation


def create_access_token(data: Dict) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "sub": data.get("sub")})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


async def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise credentials_exception
    return user


def user_to_response(user: User) -> UserResponse:
    data = {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "title": user.title,
        "institution": user.institution,
        "user_type": user.user_type,
        "join_date": user.join_date,
        "interests": json.loads(user.interests) if user.interests else [],
        "stats": json.loads(user.stats) if user.stats else None,
        "has_completed_onboarding": user.has_completed_onboarding,
        "has_selected_topics": user.has_selected_topics
    }
    return data

@router.post("/login", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or not user.hashed_password or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token({"sub": user.id})
    return Token(access_token=access_token, token_type="bearer", user_id=user.id)


@router.post("/signup", response_model=Token)
async def signup(
    user_data: UserCreate,
    db: Session = Depends(get_db)
):
    if db.query(User).filter(User.email == user_data.email).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")
    
    # Validate password strength
    password_validation = validate_password(user_data.password)
    if not password_validation["valid"]:
        error_messages = []
        if not password_validation["min_length"]:
            error_messages.append(f"Password must be at least {PASSWORD_MIN_LENGTH} characters long")
        if not password_validation["has_uppercase"]:
            error_messages.append("Password must contain at least one uppercase letter")
        if not password_validation["has_lowercase"]:
            error_messages.append("Password must contain at least one lowercase letter")
        if not password_validation["has_number"]:
            error_messages.append("Password must contain at least one number")
        if not password_validation["has_special"]:
            error_messages.append("Password must contain at least one special character")
        
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail={"message": "Password does not meet security requirements", "errors": error_messages}
        )
    
    user_id = str(uuid.uuid4())
    hashed_password = get_password_hash(user_data.password)
    interests_json = json.dumps(user_data.interests) if user_data.interests else None
    new_user = User(
        id=user_id,
        name=user_data.name,
        email=user_data.email,
        hashed_password=hashed_password,
        title=user_data.title,
        institution=user_data.institution,
        user_type=user_data.user_type,
        join_date=datetime.now().date(),
        interests=interests_json,
        stats=json.dumps({"citations": 0, "papers": 0, "hIndex": 0}) if user_data.user_type == 'researcher' else None,
        has_completed_onboarding=False,
        has_selected_topics=False
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    access_token = create_access_token({"sub": user_id})
    return Token(access_token=access_token, token_type="bearer", user_id=user_id)


@router.post("/orcid", response_model=Token)
async def orcid_login_code(request_data: dict, db: Session = Depends(get_db)):
    """
    Handle ORCID login through code exchange
    This endpoint forwards to the ORCID router implementation
    """
    from app.routers.orcid import orcid_login_code as orcid_login
    return await orcid_login(request_data, db)

@router.get("/verify", response_model=TokenVerify)
async def verify_token(current_user: User = Depends(get_current_user)):
    return TokenVerify(
        isValid=True, 
        userId=current_user.id, 
        has_completed_onboarding=current_user.has_completed_onboarding, 
        has_selected_topics=current_user.has_selected_topics,
        user_type=current_user.user_type
    )


@router.get("/user", response_model=UserResponse)
async def get_user(current_user: User = Depends(get_current_user)):
    return user_to_response(current_user)


@router.post("/onboarding", response_model=UserResponse)
async def update_onboarding_status(
    data: OnboardingUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update user's onboarding status"""
    user = db.query(User).filter(User.id == current_user.id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    
    # Update onboarding status
    user.has_completed_onboarding = data.has_completed_onboarding
    user.has_selected_topics = data.has_selected_topics
    
    # Update topics if provided
    if data.selected_topics:
        user.interests = json.dumps(data.selected_topics)
    
    db.commit()
    db.refresh(user)
    
    return user_to_response(user)
