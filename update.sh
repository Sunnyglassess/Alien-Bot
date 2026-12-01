REPO_URL="https://github.com/Sunnyglassess/Alien-Bot.git"

echo "Buscando actualizaciones de ALIENBOT..."
echo ""

if ! command -v git >/dev/null 2>&1; then
    if command -v pkg >/dev/null 2>&1; then
        echo "Instalando Git..."
        pkg install git -y
    elif command -v apt-get >/dev/null 2>&1; then
        echo "Instalando Git..."
        sudo apt-get update && sudo apt-get install -y git
    else
        echo "Error: Git no esta instalado en el sistema."
        exit 1
    fi
fi

if [ -d ".git" ]; then
    git fetch origin main
    git reset --hard origin/main
else
    rm -rf temp-update
    git clone --depth 1 "$REPO_URL" temp-update || {
        echo "Error al descargar la actualizacion desde GitHub."
        exit 1
    }
    rm -rf temp-update/.git
    cp -rf temp-update/. .
    rm -rf temp-update
fi

echo ""
echo "¡ALIENBOT actualizado a la ultima version!"
