import makeWASocket, {
    useMultiFileAuthState,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    proto,
    Browsers,
    DisconnectReason,
    jidNormalizedUser
} from '@whiskeysockets/baileys';
import { patchBaileysProto } from 'wa-sticker-formatter';
import readline from 'readline';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const SILENT_LOGS = true;
const PAIRING_CODE = 'ALIENBOT';
const AUTH_DIR = 'auth_info_baileys';

const silentLogger = {
    level: 'silent',
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    fatal: () => {},
    child: () => silentLogger
};

if (SILENT_LOGS) {
    const origLog = console.log;
    const origWarn = console.warn;
    const origInfo = console.info;
    const ignored = [
        'Closing session',
        'Opening session',
        'Removing old closed session',
        'Decrypted message with closed session',
        'SessionEntry'
    ];
    const shouldIgnore = (args) => args.some(a => typeof a === 'string' && ignored.some(i => a.includes(i)));
    console.log = (...args) => { if (!shouldIgnore(args)) origLog(...args); };
    console.info = (...args) => { if (!shouldIgnore(args)) origInfo(...args); };
    console.warn = (...args) => { if (!shouldIgnore(args)) origWarn(...args); };
}

process.on('uncaughtException', (err) => {
    if (err.message?.includes('Invalid buffer')) return;
    console.error('⚠️ Error no capturado:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('⚠️ Promesa rechazada:', reason);
});

patchBaileysProto(proto);

let currentStatusLog = '🚀 Iniciando sistema de vinculación...\n';
let activePairingCode = '';

const printBanner = () => {
    const cols = process.stdout.columns || 80;
    console.clear();

    if (cols >= 68) {
        console.log('\x1b[36m%s\x1b[0m', `
 █████╗ ██╗     ██╗███████╗███╗   ██╗    ██████╗  ██████╗ ████████╗
██╔══██╗██║     ██║██╔════╝████╗  ██║    ██╔══██╗██╔═══██╗╚══██╔══╝
███████║██║     ██║█████╗  ██╔██╗ ██║    ██████╔╝██║   ██║   ██║   
██╔══██║██║     ██║██╔══╝  ██║╚██╗██║    ██╔══██╗██║   ██║   ██║   
██║  ██║███████╗██║███████╗██║ ╚████║    ██████╔╝╚██████╔╝   ██║   
╚═╝  ╚═╝╚══════╝╚═╝╚══════╝╚═╝  ╚═══╝    ╚═════╝  ╚═════╝    ╚═╝
`);
    } else if (cols >= 38) {
        console.log('\x1b[36m%s\x1b[0m', `
 █████╗ ██╗     ██╗███████╗███╗   ██╗
██╔══██╗██║     ██║██╔════╝████╗  ██║
███████║██║     ██║█████╗  ██╔██╗ ██║
██╔══██║██║     ██║██╔══╝  ██║╚██╗██║
██║  ██║███████╗██║███████╗██║ ╚████║
╚═╝  ╚═╝╚══════╝╚═╝╚══════╝╚═╝  ╚═══╝
      ██████╗  ██████╗ ████████╗     
      ██╔══██╗██╔═══██╗╚══██╔══╝     
      ██████╔╝██║   ██║   ██║        
      ██╔══██╗██║   ██║   ██║        
      ██████╔╝╚██████╔╝   ██║        
      ╚═════╝  ╚═════╝    ╚═╝        
`);
    } else {
        console.log('\x1b[36m%s\x1b[0m', '\n╔══════════════════════╗\n║    🤖  ALIENBOT      ║\n╚══════════════════════╝\n');
    }

    if (activePairingCode) {
        console.log('=============================================');
        console.log(`🤖 [ALIENBOT] Código de vinculación: \x1b[32m${activePairingCode}\x1b[0m`);
        console.log('=============================================\n');
    } else if (currentStatusLog) {
        console.log('\x1b[32m%s\x1b[0m', currentStatusLog);
    }
};

printBanner();

process.stdout.on('resize', () => {
    printBanner();
});

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randomDelay = () => Math.floor(Math.random() * 300) + 200;

const unwrapMessage = (m) => {
    if (!m) return null;
    if (m.ephemeralMessage?.message) return unwrapMessage(m.ephemeralMessage.message);
    if (m.viewOnceMessage?.message) return unwrapMessage(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2?.message) return unwrapMessage(m.viewOnceMessageV2.message);
    if (m.documentWithCaptionMessage?.message) return unwrapMessage(m.documentWithCaptionMessage.message);
    return m;
};

const msgStore = new Map();
const saveToStore = (id, message) => {
    if (!id || !message) return;
    if (msgStore.size >= 500) {
        const firstKey = msgStore.keys().next().value;
        msgStore.delete(firstKey);
    }
    msgStore.set(id, message);
};

const comandos = new Map();
const fileCommandMap = new Map();
const commandsPath = path.join(process.cwd(), 'comandos');

if (!fs.existsSync(commandsPath)) {
    fs.mkdirSync(commandsPath, { recursive: true });
}

const loadCommandFile = async (file, isReload = false) => {
    const fullPath = path.join(commandsPath, file);

    const oldKeys = fileCommandMap.get(file);
    if (oldKeys) {
        oldKeys.forEach(k => comandos.delete(k));
        fileCommandMap.delete(file);
    }

    if (!fs.existsSync(fullPath)) {
        if (isReload) console.log(`🗑️ Comando eliminado: ${file}`);
        return;
    }

    try {
        const fileUrl = `${pathToFileURL(fullPath).href}?update=${Date.now()}`;
        const mod = await import(fileUrl);
        const comando = mod.default;

        if (!comando || !comando.name || typeof comando.execute !== 'function') {
            console.error(`⚠️ El archivo ${file} no exporta un comando válido.`);
            return;
        }

        const keys = [comando.name];
        comandos.set(comando.name, comando);
        if (Array.isArray(comando.aliases)) {
            comando.aliases.forEach(alias => {
                comandos.set(alias, comando);
                keys.push(alias);
            });
        }
        fileCommandMap.set(file, keys);

        if (isReload) {
            console.log(`♻️ Reload: !${comando.name} actualizado (${file})`);
        } else {
            console.log(`✅ Comando cargado: !${comando.name}`);
        }
    } catch (err) {
        console.error(`❌ Error al cargar el comando ${file}:`, err);
    }
};

const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
for (const file of commandFiles) {
    await loadCommandFile(file, false);
}

const reloadTimers = new Map();
fs.watch(commandsPath, (eventType, filename) => {
    if (!filename || !filename.endsWith('.js')) return;
    if (reloadTimers.has(filename)) clearTimeout(reloadTimers.get(filename));
    reloadTimers.set(filename, setTimeout(() => {
        reloadTimers.delete(filename);
        loadCommandFile(filename, true);
    }, 200));
});

let welcomeSent = false;
let activeSock = null;
let savedPhoneNumber = '';
let reconnectTimer = null;

const askPhoneNumber = async () => {
    while (true) {
        const cleanNumber = await new Promise((resolve) => {
            const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
            rl.question('\n🤖 Ingresa tu número de WhatsApp (con código de país, SIN el +): ', (answer) => {
                rl.close();
                resolve(answer.replace(/\D/g, ''));
            });
        });

        if (cleanNumber.length >= 10 && cleanNumber.length <= 15) {
            return cleanNumber;
        }

        console.log('❌ Número inválido. Asegúrate de incluir el código de país sin el símbolo + (ej: 5491122334455).');
    }
};

const destroyCurrentSocket = () => {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    if (activeSock) {
        try {
            activeSock.ev.removeAllListeners();
            activeSock.end(undefined);
        } catch {}
        activeSock = null;
    }
};

const scheduleReconnect = (delayMs = 3000) => {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToWhatsApp();
    }, delayMs);
};

async function connectToWhatsApp() {
    destroyCurrentSocket();

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

    if (!state.creds.registered && !savedPhoneNumber) {
        savedPhoneNumber = await askPhoneNumber();
    }

    let version;
    try {
        const latest = await fetchLatestBaileysVersion();
        version = latest.version;
    } catch {
        version = undefined;
    }

    const sock = makeWASocket({
        ...(version ? { version } : {}),
        logger: silentLogger,
        printQRInTerminal: false,
        browser: Browsers.ubuntu('Chrome'),
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, silentLogger)
        },
        generateHighQualityLinkPreview: false,
        syncFullHistory: false,
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 0,
        keepAliveIntervalMs: 30000
    });

    activeSock = sock;
    sock.msgStore = msgStore;
    sock.saveToStore = saveToStore;

    let pairingRequested = false;
    if (!sock.authState.creds.registered && savedPhoneNumber) {
        setTimeout(async () => {
            if (pairingRequested || sock !== activeSock || sock.authState.creds.registered) return;
            pairingRequested = true;
            try {
                let code;
                try {
                    code = await sock.requestPairingCode(savedPhoneNumber, PAIRING_CODE);
                } catch {
                    code = await sock.requestPairingCode(savedPhoneNumber);
                }
                if (sock !== activeSock) return;
                activePairingCode = code;
                console.log('\n=============================================');
                console.log(`🤖 [ALIENBOT] Código de vinculación: \x1b[32m${code}\x1b[0m`);
                console.log('=============================================\n');
            } catch (err) {
                pairingRequested = false;
                const errMsg = err?.message || String(err);
                console.error('❌ Error al solicitar el código de vinculación:', errMsg);
                if (errMsg.toLowerCase().includes('phone') || errMsg.toLowerCase().includes('number') || errMsg.toLowerCase().includes('invalid')) {
                    savedPhoneNumber = '';
                    destroyCurrentSocket();
                    connectToWhatsApp();
                }
            }
        }, 3000);
    }

    sock.ev.process(async (events) => {
        if (sock !== activeSock) return;

        if (events['creds.update']) {
            await saveCreds();
        }

        if (events['connection.update']) {
            const { connection, lastDisconnect } = events['connection.update'];

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const reasonText = lastDisconnect?.error?.message || '';

                if (
                    statusCode === DisconnectReason.loggedOut ||
                    statusCode === DisconnectReason.badSession ||
                    statusCode === 401
                ) {
                    welcomeSent = false;
                    activePairingCode = '';
                    savedPhoneNumber = '';
                    msgStore.clear();
                    try {
                        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
                    } catch {}
                    currentStatusLog = '⚠️ Sesión cerrada detectada. Carpeta de sesión eliminada, reiniciando vinculación...\n';
                    console.log(`\n${currentStatusLog}`);
                    scheduleReconnect(1500);
                    return;
                }

                if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
                    currentStatusLog = '⚠️ Sesión abierta en otra instancia. Deteniendo proceso...\n';
                    console.log(currentStatusLog);
                    destroyCurrentSocket();
                    process.exit(1);
                }

                if (statusCode === DisconnectReason.restartRequired || statusCode === 515) {
                    currentStatusLog = '🔄 Completando vinculación...\n';
                    console.log(currentStatusLog);
                    scheduleReconnect(1000);
                    return;
                }

                currentStatusLog = `🔄 Reconectando${statusCode ? ` (${statusCode})` : ''}... ${reasonText}\n`;
                console.log(currentStatusLog);
                scheduleReconnect(3000);
            }

            if (connection === 'open') {
                activePairingCode = '';
                currentStatusLog = '✅ [ALIENBOT] Conectado y listo.\n';
                console.log(`\n${currentStatusLog}`);

                if (!welcomeSent && sock.user?.id) {
                    welcomeSent = true;
                    const ownerJid = jidNormalizedUser(sock.user.id);
                    const ownerNumber = ownerJid.split('@')[0];

                    const menuText = `👽 *¡Bienvenido a ALIENBOT!* 🚀\n\nAquí tienes tu guía rápida de comandos:\n\n🖼️ *Crear Stickers (responde al archivo):*\n▫️ !sticker o !s (usa -d para deformar a 512x512)\n▫️ !soundsticker o !sa (video con audio, usa -d para 512x512)\n\n🔄 *Convertir Stickers (responde al sticker):*\n▫️ !toimage (Sticker a imagen PNG)\n▫️ !tovideo (Sticker animado a video MP4 con audio, usa -na para silenciar)\n\n📥 *Buscar y Descargar Videos / Música:*\n▫️ !yt <búsqueda> o !dl <link> [calidad]\n   • Ej: !yt time to pretend -a\n   • Calidades: 1080, 720 (por defecto), 480, 360\n   • -a : Descargar solo audio MP3\n   • -ptt : Enviar como nota de voz\n   • -mute : Descargar video sin audio\n   • -doc : Enviar como documento (sin compresión)\n   • -ss 00:10 -to 00:30 : Recortar fragmento\n\n⚠️ *Nota:* Los videos para stickers deben durar hasta 25 segundos.\n¡Disfruta tu bot! 👽`;
                    setTimeout(async () => {
                        if (sock !== activeSock) return;
                        try {
                            await sock.assertSessions([ownerJid], true);
                            await sock.sendMessage(ownerJid, { text: menuText });
                            console.log(`📩 Guía de comandos enviada a tu chat personal (${ownerNumber})`);
                        } catch (e) {
                            welcomeSent = false;
                            console.error('❌ Error enviando la guía al self chat:', e);
                        }
                    }, 4000);
                }
            }
        }

        if (events['messages.upsert']) {
            const { messages, type } = events['messages.upsert'];

            for (const m of messages) {
                if (m?.key?.id && m?.message) {
                    saveToStore(m.key.id, unwrapMessage(m.message) || m.message);
                }
            }

            if (type !== 'notify') return;

            for (const msg of messages) {
                if (!msg?.message) continue;

                const jid = msg.key.remoteJid;
                if (!jid || jid === 'status@broadcast') continue;

                const unwrapped = unwrapMessage(msg.message);
                if (!unwrapped) continue;
                msg.message = unwrapped;

                const text = (
                    unwrapped.conversation ||
                    unwrapped.extendedTextMessage?.text ||
                    unwrapped.imageMessage?.caption ||
                    unwrapped.videoMessage?.caption ||
                    unwrapped.documentMessage?.caption ||
                    ''
                ).trim();

                if (!text.startsWith('!')) continue;

                const args = text.slice(1).split(/ +/);
                const commandName = args.shift().toLowerCase();

                const comando = comandos.get(commandName);
                if (comando) {
                    try {
                        await wait(randomDelay());
                        await sock.sendMessage(jid, { react: { text: '⏳', key: msg.key } });
                        await sock.sendPresenceUpdate('composing', jid);

                        await comando.execute(sock, msg, jid);

                        await sock.sendPresenceUpdate('paused', jid);
                        await sock.sendMessage(jid, { react: { text: '✅', key: msg.key } });
                    } catch (error) {
                        console.error(`\n❌ Error crítico ejecutando !${commandName}:\n`, error);
                        await sock.sendPresenceUpdate('paused', jid);
                        await sock.sendMessage(jid, { react: { text: '❌', key: msg.key } });
                    }
                }
            }
        }
    });
}

connectToWhatsApp();
