import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isTermux = process.env.PREFIX?.includes('com.termux');
const MAX_MEDIA_BYTES = 64 * 1024 * 1024;
const MAX_DOC_BYTES = 100 * 1024 * 1024;

const resolveYtDlp = () => {
    const localBin = path.join(process.cwd(), isWindows ? 'yt-dlp.exe' : 'yt-dlp');
    if (fsSync.existsSync(localBin)) return localBin;

    if (isWindows) {
        try {
            const out = execFileSync('where', ['yt-dlp'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
            const found = out.split(/\r?\n/).map(s => s.trim()).find(Boolean);
            if (found) return found;
        } catch {}
        const localAppData = process.env.LOCALAPPDATA || '';
        const linkPath = path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe');
        if (fsSync.existsSync(linkPath)) return linkPath;
    } else if (isTermux) {
        const termuxBin = path.join(process.env.PREFIX, 'bin', 'yt-dlp');
        if (fsSync.existsSync(termuxBin)) return termuxBin;
    }

    return 'yt-dlp';
};

const parseDownloadOptions = (m) => {
    const text = (
        m?.conversation ||
        m?.extendedTextMessage?.text ||
        m?.imageMessage?.caption ||
        m?.videoMessage?.caption ||
        m?.documentMessage?.caption ||
        ''
    ).trim();

    const tokens = text.split(/\s+/).slice(1);
    const opts = {
        url: null,
        query: '',
        quality: 720,
        audioOnly: false,
        ptt: false,
        mute: false,
        asDoc: false,
        start: null,
        end: null
    };

    const queryParts = [];

    for (let i = 0; i < tokens.length; i++) {
        const raw = tokens[i];
        const lower = raw.toLowerCase();

        if (/^https?:\/\//i.test(raw)) {
            opts.url = raw;
            continue;
        }

        const resMatch = lower.match(/^(144|240|360|480|720|1080|1440|2160)p?$/);
        if (resMatch) {
            opts.quality = Number(resMatch[1]);
            continue;
        }

        if (lower === '4k') {
            opts.quality = 2160;
            continue;
        }

        if (lower === '2k') {
            opts.quality = 1440;
            continue;
        }

        if (lower === '-a' || lower === '-mp3' || lower === '--audio') {
            opts.audioOnly = true;
            continue;
        }

        if (lower === '-ptt' || lower === '-vn' || lower === '--voice') {
            opts.audioOnly = true;
            opts.ptt = true;
            continue;
        }

        if (lower === '-mute' || lower === '-na' || lower === '--no-audio') {
            opts.mute = true;
            continue;
        }

        if (lower === '-doc' || lower === '-d' || lower === '--document') {
            opts.asDoc = true;
            continue;
        }

        if ((lower === '-ss' || lower === '--start') && tokens[i + 1]) {
            opts.start = tokens[++i];
            continue;
        }

        if ((lower === '-to' || lower === '--end') && tokens[i + 1]) {
            opts.end = tokens[++i];
            continue;
        }

        queryParts.push(raw);
    }

    opts.query = queryParts.join(' ').trim();

    if (!opts.url && !opts.query) {
        const quoted = m?.extendedTextMessage?.contextInfo?.quotedMessage;
        const qText = (
            quoted?.conversation ||
            quoted?.extendedTextMessage?.text ||
            quoted?.imageMessage?.caption ||
            quoted?.videoMessage?.caption ||
            ''
        ).trim();
        const match = qText.match(/https?:\/\/[^\s]+/i);
        if (match) {
            opts.url = match[0];
        } else if (qText) {
            opts.query = qText;
        }
    }

    return opts;
};

export default {
    name: 'download',
    aliases: ['dl', 'yt'],
    execute: async (sock, msg, jid) => {
        const opts = parseDownloadOptions(msg.message);
        const target = opts.url || (opts.query ? `ytsearch1:${opts.query}` : null);

        if (!target) {
            return sock.sendMessage(
                jid,
                { text: '⚠️ Envía un enlace o el nombre a buscar.\nEj: !yt time to pretend\nEj: !dl https://... 720\nOpciones: 1080/720/480/360, -a (mp3), -ptt (nota de voz), -mute (sin audio), -doc (documento), -ss 00:10 -to 00:30' },
                { quoted: msg }
            );
        }

        const tempDir = path.join(os.tmpdir(), 'alien-dl-' + Date.now());
        const ytDlpBin = resolveYtDlp();
        const sizeLimit = opts.asDoc ? MAX_DOC_BYTES : MAX_MEDIA_BYTES;
        const sizeTag = opts.asDoc ? '95M' : '60M';

        try {
            await fs.mkdir(tempDir, { recursive: true });
            const outTemplate = path.join(tempDir, 'media.%(ext)s');

            const args = [
                '--no-playlist',
                '--no-warnings',
                '--max-filesize', sizeTag,
                '--print', 'after_move:TITLE:%(title)s'
            ];

            if (opts.start || opts.end) {
                const startVal = opts.start || '0';
                const endVal = opts.end || 'inf';
                args.push('--download-sections', `*${startVal}-${endVal}`);
            }

            if (opts.audioOnly) {
                args.push(
                    '-x',
                    '--audio-format', 'mp3',
                    '--audio-quality', '5',
                    '-o', outTemplate,
                    target
                );
            } else if (opts.mute) {
                args.push(
                    '-f', `bestvideo[ext=mp4][height<=${opts.quality}]/bestvideo[height<=${opts.quality}]/best[height<=${opts.quality}]`,
                    '--postprocessor-args', 'ffmpeg:-an',
                    '--merge-output-format', 'mp4',
                    '-o', outTemplate,
                    target
                );
            } else {
                args.push(
                    '-f', `bestvideo[ext=mp4][height<=${opts.quality}]+bestaudio[ext=m4a]/best[ext=mp4][height<=${opts.quality}]/bestvideo[height<=${opts.quality}]+bestaudio/best[height<=${opts.quality}]/best`,
                    '--merge-output-format', 'mp4',
                    '-o', outTemplate,
                    target
                );
            }

            const { stdout } = await execFileAsync(ytDlpBin, args, { windowsHide: true, timeout: 180000 });

            const titleLine = stdout?.split(/\r?\n/).find(l => l.startsWith('TITLE:'));
            const mediaTitle = titleLine ? titleLine.replace('TITLE:', '').trim() : '';

            const files = await fs.readdir(tempDir);
            const mediaFile = files.find(f => f.startsWith('media.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));

            if (!mediaFile) {
                return sock.sendMessage(jid, { text: `❌ No se encontraron resultados o el archivo supera el límite de ${sizeTag}.` }, { quoted: msg });
            }

            const fullMediaPath = path.join(tempDir, mediaFile);
            const stat = await fs.stat(fullMediaPath);

            if (stat.size > sizeLimit) {
                return sock.sendMessage(jid, { text: `❌ El archivo supera el límite permitido (${opts.asDoc ? '100 MB' : '64 MB'}). Prueba con una calidad menor (ej: 480 o 360).` }, { quoted: msg });
            }

            const mediaBuffer = await fs.readFile(fullMediaPath);
            const safeFileName = (mediaTitle || 'descarga').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);

            if (opts.asDoc) {
                const mime = opts.audioOnly ? 'audio/mpeg' : 'video/mp4';
                const fileName = opts.audioOnly ? `${safeFileName}.mp3` : `${safeFileName}_${opts.quality}p.mp4`;
                await sock.sendMessage(jid, { document: mediaBuffer, mimetype: mime, fileName }, { quoted: msg });
            } else if (opts.audioOnly) {
                await sock.sendMessage(jid, { audio: mediaBuffer, mimetype: 'audio/mpeg', ptt: opts.ptt }, { quoted: msg });
            } else {
                const caption = mediaTitle
                    ? `🎬 *${mediaTitle}* (${opts.quality}p)`
                    : `Aquí tienes tu descarga (${opts.quality}p). 📥`;
                await sock.sendMessage(jid, { video: mediaBuffer, caption }, { quoted: msg });
            }
        } catch (e) {
            if (e.code === 'ENOENT') {
                return sock.sendMessage(jid, { text: '❌ yt-dlp no está instalado. Reinicia el bot con start.bat o start.sh para instalarlo.' }, { quoted: msg });
            }
            console.error('❌ Error en !download:', e.stderr || e.message || e);
            await sock.sendMessage(jid, { text: '❌ Error al buscar o descargar el contenido.' }, { quoted: msg });
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }
};
