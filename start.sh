if command -v pkg >/dev/null 2>&1; then
    MISSING_PKGS=""
    command -v ffmpeg >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS ffmpeg"
    command -v git >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS git"
    command -v python >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS python"
    if [ -n "$MISSING_PKGS" ]; then
        echo "Instalando dependencias del sistema:$MISSING_PKGS..."
        pkg install -y $MISSING_PKGS
    fi
    if ! command -v yt-dlp >/dev/null 2>&1; then
        echo "Instalando yt-dlp..."
        pip install -U yt-dlp
    fi
elif command -v apt-get >/dev/null 2>&1; then
    if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || ! command -v yt-dlp >/dev/null 2>&1; then
        echo "Instalando FFmpeg, Git y yt-dlp..."
        sudo apt-get update && sudo apt-get install -y ffmpeg git yt-dlp
    fi
fi

if [ ! -d "node_modules" ]; then
    echo "Instalando dependencias base..."
    npm install --no-save
fi

NEED_WSF=0
NEED_SHARP_WASM=0

[ ! -d "node_modules/wa-sticker-formatter" ] && NEED_WSF=1

if echo "$PREFIX" | grep -q "com.termux"; then
    if ! node -e "import('sharp')" >/dev/null 2>&1; then
        NEED_SHARP_WASM=1
    fi
fi

if [ "$NEED_WSF" -eq 1 ]; then
    echo ""
    echo "Descargando wa-sticker-formatter..."
    rm -rf temp-wsf
    git clone https://github.com/AlenVelocity/wa-sticker-formatter.git temp-wsf

    cd temp-wsf
    echo ""
    echo "Compilando paquete..."
    npm install --ignore-scripts=false
    npm run build
    npm pack
    cd ..
fi

EXTRA_PKGS=""
[ "$NEED_WSF" -eq 1 ] && EXTRA_PKGS="$EXTRA_PKGS ./temp-wsf/*.tgz"

if [ "$NEED_SHARP_WASM" -eq 1 ]; then
    echo "Configurando sharp para Android..."
    SHARP_VER=$(node -p "require('./node_modules/sharp/package.json').version" 2>/dev/null || echo "0.34.5")
    EXTRA_PKGS="$EXTRA_PKGS @img/sharp-wasm32@${SHARP_VER}"
fi

if [ -n "$EXTRA_PKGS" ]; then
    echo ""
    echo "Instalando paquetes adicionales..."
    npm install $EXTRA_PKGS --no-save --force
    rm -rf temp-wsf
    echo ""
    echo "¡Instalacion completada!"
fi

if [ -f "node_modules/ffmpeg-static/ffmpeg" ]; then
    FFMPEG_SIZE=$(wc -c < "node_modules/ffmpeg-static/ffmpeg" 2>/dev/null || echo 0)
    if [ "$FFMPEG_SIZE" -lt 25000000 ]; then
        rm -f "node_modules/ffmpeg-static/ffmpeg"
    fi
fi

echo "Iniciando ALIENBOT..."
node index.js