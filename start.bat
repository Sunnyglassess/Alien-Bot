@echo off
title ALIENBOT
color 0A

IF NOT EXIST "node_modules" (
    echo Instalando dependencias base...
    call npm install
)

IF NOT EXIST "node_modules\wa-sticker-formatter" (
    echo.
    echo Descargando wa-sticker-formatter...
    if exist "temp-wsf" rmdir /s /q "temp-wsf"
    git clone https://github.com/AlenVelocity/wa-sticker-formatter.git temp-wsf
    
    cd temp-wsf
    echo.
    echo Compilando paquete...
    call npm install
    call npm run build
    call npm pack
    cd ..

    echo.
    echo Instalando wa-sticker-formatter...
    for %%f in (temp-wsf\*.tgz) do call npm install "%%f"
    
    rmdir /s /q temp-wsf
    echo.
    echo ¡Instalacion completada!
)

IF EXIST "node_modules\ffmpeg-static\ffmpeg.exe" (
    for %%A in ("node_modules\ffmpeg-static\ffmpeg.exe") do (
        if %%~zA LSS 25000000 del /f /q "node_modules\ffmpeg-static\ffmpeg.exe"
    )
)

IF NOT EXIST "node_modules\ffmpeg-static\ffmpeg.exe" (
    where ffmpeg >nul 2>nul
    if errorlevel 1 (
        echo Instalando FFmpeg...
        winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
    )
)

IF NOT EXIST "yt-dlp.exe" (
    where yt-dlp >nul 2>nul
    if errorlevel 1 (
        echo Instalando yt-dlp...
        curl -L -s https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe -o yt-dlp.exe
    )
)

echo.
echo Iniciando ALIENBOT...
node index.js
pause