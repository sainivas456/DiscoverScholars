
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
import os
import json
import uuid
from datetime import datetime
import httpx
from app.db.database import get_db
from app.db.models import User
from app.schemas import Token

router = APIRouter()

# ORCID OAuth settings
ORCID_CLIENT_ID = os.environ.get("ORCID_CLIENT_ID", "APP-XXXXXXXXXXXXXXXXXX")
ORCID_CLIENT_SECRET = os.environ.get("ORCID_CLIENT_SECRET", "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx")
ORCID_SANDBOX = os.environ.get("ORCID_SANDBOX", "true").lower() == "true"

# Use sandbox or production API based on environment setting
ORCID_BASE_URL = "https://sandbox.orcid.org" if ORCID_SANDBOX else "https://orcid.org"
ORCID_API_URL = "https://api.sandbox.orcid.org/v3.0" if ORCID_SANDBOX else "https://api.orcid.org/v3.0"

@router.post("/orcid", response_model=Token)
async def orcid_login_code(request_data: dict, db: Session = Depends(get_db)):
    """
    Handle ORCID login through authorization code flow.
    This endpoint is called by the frontend after receiving a code from ORCID.
    """
    code = request_data.get("code")
    redirect_uri = request_data.get("redirect_uri")
    
    if not code or not redirect_uri:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing code or redirect_uri"
        )
    
    try:
        # Exchange code for token with ORCID
        async with httpx.AsyncClient() as client:
            token_response = await client.post(
                f"{ORCID_BASE_URL}/oauth/token",
                data={
                    "client_id": ORCID_CLIENT_ID,
                    "client_secret": ORCID_CLIENT_SECRET,
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect_uri
                },
                headers={"Accept": "application/json"}
            )
            
            if token_response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"ORCID OAuth error: {token_response.text}"
                )
            
            token_data = token_response.json()
            orcid_token = token_data.get("access_token")
            orcid_id = token_data.get("orcid")
            
            if not orcid_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="ORCID ID not found in token response"
                )
            
            # Get user info from ORCID
            user_response = await client.get(
                f"{ORCID_API_URL}/{orcid_id}/person",
                headers={
                    "Authorization": f"Bearer {orcid_token}",
                    "Accept": "application/json"
                }
            )
            
            if user_response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"ORCID API error: {user_response.text}"
                )
            
            orcid_user = user_response.json()
            
            # Extract name information
            given_name = orcid_user.get("name", {}).get("given-names", {}).get("value", "")
            family_name = orcid_user.get("name", {}).get("family-name", {}).get("value", "")
            name = f"{given_name} {family_name}".strip() or f"ORCID User {orcid_id}"
            
            # Get email (if available and public)
            email = None
            emails = orcid_user.get("emails", {}).get("email", [])
            for email_obj in emails:
                if email_obj.get("primary") and email_obj.get("verified"):
                    email = email_obj.get("email")
                    break
            
            if not email:
                email = f"orcid_{orcid_id}@example.com"
            
            # Check if user exists
            user = db.query(User).filter(User.orcid_id == orcid_id).first()
            is_new_user = False
            
            # If user doesn't exist, create a new one
            if not user:
                is_new_user = True
                user_id = str(uuid.uuid4())
                
                # Get institution information if available
                institution = None
                affiliations = orcid_user.get("employments", {}).get("employment-summary", [])
                if affiliations and len(affiliations) > 0:
                    institution = affiliations[0].get("organization", {}).get("name", None)
                
                new_user = User(
                    id=user_id,
                    name=name,
                    email=email,
                    orcid_id=orcid_id,
                    user_type="researcher",  # ORCID users are researchers by default
                    institution=institution,
                    interests=json.dumps([]),
                    join_date=datetime.now().date(),
                    stats=json.dumps({"citations": 0, "papers": 0, "hIndex": 0}),
                    has_completed_onboarding=False,
                    has_selected_topics=False
                )
                
                db.add(new_user)
                db.commit()
                db.refresh(new_user)
                user = new_user
            
            # Import from auth.py
            from app.routers.auth import create_access_token
            
            # Create access token
            access_token = create_access_token({"sub": user.id})
            return {
                "access_token": access_token,
                "token_type": "bearer",
                "user_id": user.id,
                "is_new_user": is_new_user
            }
            
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"ORCID authentication failed: {str(e)}"
        )

@router.get("/orcid/verify", response_model=dict)
async def verify_orcid_researcher(
    orcid_id: str,
    db: Session = Depends(get_db)
):
    """
    Verify if an ORCID ID belongs to a legitimate researcher
    
    This endpoint checks the ORCID record for:
    - Publications
    - Education history
    - Employment history at research institutions
    """
    try:
        async with httpx.AsyncClient() as client:
            # Check publications
            works_response = await client.get(
                f"{ORCID_API_URL}/{orcid_id}/works",
                headers={"Accept": "application/json"}
            )
            
            if works_response.status_code != 200:
                return {"is_verified": False, "reason": "Could not verify publications"}
            
            works = works_response.json()
            has_publications = len(works.get("group", [])) > 0
            
            # For a full implementation, we would also check education and employment
            # This is a simplified version
            
            return {
                "is_verified": has_publications,
                "publications_count": len(works.get("group", [])),
                "verification_date": datetime.now().isoformat()
            }
            
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"ORCID verification failed: {str(e)}"
        )
