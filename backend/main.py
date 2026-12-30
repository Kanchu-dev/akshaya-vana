
import os
import re
import jwt

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from pwdlib import PasswordHash
from dotenv import load_dotenv

from database import get_db_connection


# ---------------- CONFIGURATION ----------------

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

password_hash = PasswordHash.recommended()
security = HTTPBearer(auto_error=False)


app = FastAPI(
    title="Akshaya Vana",
    description="Environmental Project Management System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- JWT AUTHENTICATION ----------------

def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)
):
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Please login first"
        )

    if not SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="SECRET_KEY is missing from backend .env file"
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")
        role = payload.get("role")

        if not user_id:
            raise HTTPException(
                status_code=401,
                detail="Invalid authentication token"
            )

        return {
            "id": user_id,
            "role": role
        }

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=401,
            detail="Your login has expired. Please login again."
        )

    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=401,
            detail="Invalid authentication token"
        )


# ---------------- HOME ----------------

@app.get("/")
def home():
    return {
        "message": "Welcome to Akshaya Vana",
        "status": "Backend is running successfully"
    }


# ---------------- USER AUTHENTICATION ----------------

class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: str
    password: str


def create_access_token(user_id, role):

    if not SECRET_KEY:
        raise HTTPException(
            status_code=500,
            detail="SECRET_KEY is missing from backend .env file"
        )

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": expire
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


# ---------------- REGISTER ----------------

@app.post("/register")
def register_user(user: UserRegister):

    username = user.username.strip()
    email = user.email.strip().lower()

    if not username:
        raise HTTPException(
            status_code=400,
            detail="Username is required"
        )

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(
            status_code=400,
            detail="Enter a valid email address"
        )

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id FROM users
            WHERE username = %s OR email = %s
            """,
            (username, email)
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=400,
                detail="Username or email already registered"
            )

        hashed_password = password_hash.hash(user.password)

        cursor.execute(
            """
            INSERT INTO users (username, email, password_hash)
            VALUES (%s, %s, %s)
            """,
            (username, email, hashed_password)
        )

        connection.commit()

        return {
            "status": "success",
            "message": "User registered successfully"
        }

    except HTTPException:
        raise

    except Exception:
        connection.rollback()

        raise HTTPException(
            status_code=500,
            detail="Registration failed. Please try again."
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ---------------- LOGIN ----------------

@app.post("/login")
def login_user(user: UserLogin):

    email = user.email.strip().lower()

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id, username, email, password_hash, role
            FROM users
            WHERE email = %s
            """,
            (email,)
        )

        db_user = cursor.fetchone()

        if not db_user or not password_hash.verify(
            user.password,
            db_user["password_hash"]
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        token = create_access_token(
            db_user["id"],
            db_user["role"]
        )

        return {
            "status": "success",
            "message": "Login successful",
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": db_user["id"],
                "username": db_user["username"],
                "email": db_user["email"],
                "role": db_user["role"]
            }
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Login failed. Please try again."
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ---------------- PROJECT MODEL ----------------

class ProjectCreate(BaseModel):
    project_name: str
    location: str
    description: Optional[str] = None
    status: str = "Pending"
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    target_quantity: int = Field(default=0, ge=0)
    completed_quantity: int = Field(default=0, ge=0)


# ---------------- PROJECT PROGRESS ----------------

def calculate_progress(project):

    target = project["target_quantity"] or 0
    completed = project["completed_quantity"] or 0

    project["progress_percentage"] = (
        round((completed / target) * 100, 2)
        if target > 0 else 0
    )

    return project


# ---------------- GET ALL PROJECTS ----------------

@app.get("/projects")
def get_projects(
    current_user: dict = Depends(get_current_user)
):

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT * FROM projects")

        projects = cursor.fetchall()

        projects = [
            calculate_progress(project)
            for project in projects
        ]

        return {
            "status": "success",
            "total_projects": len(projects),
            "projects": projects
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not retrieve projects"
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ---------------- ADD PROJECT ----------------

@app.post("/projects")
def create_project(
    project: ProjectCreate,
    current_user: dict = Depends(get_current_user)
):

    if project.completed_quantity > project.target_quantity:
        raise HTTPException(
            status_code=400,
            detail="Completed quantity cannot exceed target quantity"
        )

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor()

        query = """
            INSERT INTO projects
            (
                project_name,
                location,
                description,
                status,
                start_date,
                end_date,
                target_quantity,
                completed_quantity
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """

        values = (
            project.project_name,
            project.location,
            project.description,
            project.status,
            project.start_date,
            project.end_date,
            project.target_quantity,
            project.completed_quantity
        )

        cursor.execute(query, values)

        connection.commit()

        return {
            "status": "success",
            "message": "Project created successfully",
            "project_id": cursor.lastrowid
        }

    except Exception:
        connection.rollback()

        raise HTTPException(
            status_code=500,
            detail="Could not create project"
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ---------------- UPDATE PROJECT ----------------

@app.put("/projects/{project_id}")
def update_project(
    project_id: int,
    project: ProjectCreate,
    current_user: dict = Depends(get_current_user)
):

    if project.completed_quantity > project.target_quantity:
        raise HTTPException(
            status_code=400,
            detail="Completed quantity cannot exceed target quantity"
        )

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT id FROM projects WHERE id = %s",
            (project_id,)
        )

        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        query = """
            UPDATE projects
            SET project_name = %s,
                location = %s,
                description = %s,
                status = %s,
                start_date = %s,
                end_date = %s,
                target_quantity = %s,
                completed_quantity = %s
            WHERE id = %s
        """

        values = (
            project.project_name,
            project.location,
            project.description,
            project.status,
            project.start_date,
            project.end_date,
            project.target_quantity,
            project.completed_quantity,
            project_id
        )

        cursor.execute(query, values)

        connection.commit()

        return {
            "status": "success",
            "message": "Project updated successfully"
        }

    except HTTPException:
        raise

    except Exception:
        connection.rollback()

        raise HTTPException(
            status_code=500,
            detail="Could not update project"
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ---------------- DELETE PROJECT ----------------

@app.delete("/projects/{project_id}")
def delete_project(
    project_id: int,
    current_user: dict = Depends(get_current_user)
):

    connection = get_db_connection()

    if connection is None:
        raise HTTPException(
            status_code=500,
            detail="Database connection failed"
        )

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT id FROM projects WHERE id = %s",
            (project_id,)
        )

        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        cursor.execute(
            "DELETE FROM projects WHERE id = %s",
            (project_id,)
        )

        connection.commit()

        return {
            "status": "success",
            "message": "Project deleted successfully"
        }

    except HTTPException:
        raise

    except Exception:
        connection.rollback()

        raise HTTPException(
            status_code=500,
            detail="Could not delete project"
        )

    finally:
        if cursor:
            cursor.close()
        connection.close()
