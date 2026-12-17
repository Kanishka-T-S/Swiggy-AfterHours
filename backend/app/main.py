
from fastapi import FastAPI

app = FastAPI(
    title="Swiggy AfterHours API",
    description="AI-powered late-night food discovery platform",
    version="1.0.0"
)

@app.get("/")
def home():
    return {
        "message": "Welcome to Swiggy AfterHours!",
        "status": "running"
    }

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "Swiggy AfterHours"
    }
