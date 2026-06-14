from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Mongo
    mongodb_uri: str
    mongodb_db: str = "discom"

    # Public URL
    public_url: str = "http://localhost:8000"

    # Inference timing for duration estimation
    seconds_per_token_estimate: float = 0.4


@lru_cache
def get_settings() -> Settings:
    return Settings()
