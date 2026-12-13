@echo off
REM SmartVAT365 - start on this PC (needs XAMPP MySQL running)
cd /d "%~dp0"
set PHP=C:\xampp\php\php.exe
echo Starting SmartVAT365 at http://localhost:8000  (close this window to stop)
start "" http://localhost:8000
"%PHP%" artisan serve --host=127.0.0.1 --port=8000
