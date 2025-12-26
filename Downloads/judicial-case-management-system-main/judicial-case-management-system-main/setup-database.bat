@echo off
echo ========================================
echo PostgreSQL Database Setup
echo ========================================
echo.

echo Restarting PostgreSQL service...
net stop postgresql-x64-17
net start postgresql-x64-17
echo.

echo Testing connection...
set PGPASSWORD=postgres
"C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "SELECT version();"
echo.

echo Database setup complete!
echo.
echo Now run: npx prisma db push
echo Then run: npm run start:dev
echo.
pause
