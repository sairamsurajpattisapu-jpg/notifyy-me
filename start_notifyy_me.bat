@echo off
title Notifyy Me Full-Stack Launcher
echo Starting Notifyy Me FastAPI Backend (Port 8000)...
start "Notifyy Me Backend" cmd /k "cd /d %~dp0backend && call .venv\Scripts\activate.bat && uvicorn app.main:app --host 0.0.0.0 --port 8000"

echo Starting Notifyy Me Vite Frontend (Port 5173)...
start "Notifyy Me Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"
