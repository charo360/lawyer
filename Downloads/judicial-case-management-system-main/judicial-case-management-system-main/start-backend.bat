@echo off
echo Starting Backend Server...
echo.

REM Kill any existing node processes
taskkill /F /IM node.exe 2>nul

REM Wait a moment
timeout /t 2 /nobreak >nul

REM Start the backend
npm run start:dev

pause
