from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

CANONICAL_DOMAINS: list[str] = [
    "Machine Learning",
    "Natural Language Processing",
    "Computer Vision",
    "Graph Neural Networks",
    "Quantum Computing",
    "Bioinformatics",
    "Neuroscience",
    "Climate Science",
    "Robotics and Autonomous Systems",
    "Cybersecurity and Privacy",
    "Data Science and Databases",
    "Human-Computer Interaction",
    "Software Engineering",
    "Materials and Computational Physics",
    "Medicine and Health Informatics",
    "Mathematics and Statistics",
]

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: Literal["development", "production", "test"] = "development"
    database_url: str = "postgresql+psycopg://localhost:5432/discoverscholars"

    jwt_secret_key: str = "dev-local-secret-key-not-for-production-use-32bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14
    cookie_secure: bool = False

    cors_origins: str = "http://localhost:8080,http://localhost:5173,http://127.0.0.1:8080"

    openalex_mailto: str = "discoverscholars@example.com"
    openalex_api_key: str = ""
    embedding_model_name: str = "sentence-transformers/all-MiniLM-L6-v2"
    embedding_dim: int = 384

    llm_provider: Literal["none", "gemini", "openai", "ollama"] = "none"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    ollama_base_url: str = "http://localhost:11434/v1"
    ollama_model: str = "llama3.2"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_secret_key(cls, value: str, info) -> str:
        env = info.data.get("environment", "development")
        weak = (
            not value
            or len(value) < 32
            or value.startswith("change-me")
            or value.startswith("your_")
            or "not-for-production" in value
        )
        if env == "production" and weak:
            raise ValueError(
                "JWT_SECRET_KEY must be a strong secret (>=32 chars) in production."
            )
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
