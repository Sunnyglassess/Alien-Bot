import { spawn, execFileSync } from 'child_process';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const isWindows = process.platform === 'win32';
const isTermux = process.env.PREFIX?.includes('com.termux');
const AUTO_DOC_THRESHOLD = 64 * 1024 * 1024;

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

const renderProgressBar = (percent) => {
    const clamped = Math.max(0, Math.min(100, percent));
    const filled = Math.round(clamped / 10);
    const empty = 10 - filled;
    return `[${'█'.repeat(filled)}${'░'.repeat(empty)}] ${clamped.toFixed(1)}%`;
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
        let statusMsg = null;

        const updateStatus = async (text) => {
            if (!statusMsg?.key) return;
            await sock.sendMessage(jid, { text, edit: statusMsg.key }).catch(() => {});
        };

        try {
            await fs.mkdir(tempDir, { recursive: true });
            const outTemplate = path.join(tempDir, 'media.%(ext)s');

            statusMsg = await sock.sendMessage(
                jid,
                { text: `📥 *Preparando descarga...*\n${renderProgressBar(0)}` },
                { quoted: msg }
            );

            const args = [
                '--no-playlist',
                '--no-warnings',
                '--newline',
                '--progress',
                '--progress-template', 'download:PROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._total_bytes_estimate_str)s',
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
                    '--audio-quality', '0',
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

            const stdoutLines = [];
            const stderrLines = [];

            await new Promise((resolve, reject) => {
                const child = spawn(ytDlpBin, args, { windowsHide: true });
                let lastEditTime = 0;
                let lastStep = -1;
                let lineBuffer = '';
                let mergingNotified = false;

                const handleLine = (line) => {
                    const clean = line.trim();
                    if (!clean) return;
                    stdoutLines.push(clean);

                    if (clean.startsWith('PROG|')) {
                        const [, pctRaw, speedRaw, sizeRaw] = clean.split('|');
                        const pct = parseFloat((pctRaw || '0').replace('%', '').trim());
                        if (!Number.isNaN(pct)) {
                            const step = Math.floor(pct / 10);
                            const now = Date.now();
                            if (step > lastStep && now - lastEditTime >= 1500) {
                                lastStep = step;
                                lastEditTime = now;
                                const bar = renderProgressBar(pct);
                                const extra = [sizeRaw?.trim(), speedRaw?.trim()].filter(v => v && v !== 'N/A').join(' • ');
                                updateStatus(`📥 *Descargando...*\n${bar}${extra ? `\n⚡ ${extra}` : ''}`);
                            }
                        }
                    } else if ((clean.startsWith('[Merger]') || clean.startsWith('[ExtractAudio]')) && !mergingNotified) {
                        mergingNotified = true;
                        updateStatus(`⚙️ *Procesando archivo...*\n${renderProgressBar(100)}`);
                    }
                };

                child.stdout.on('data', (chunk) => {
                    lineBuffer += chunk.toString('utf8');
                    const parts = lineBuffer.split(/\r?\n|\r/);
                    lineBuffer = parts.pop() || '';
                    for (const part of parts) handleLine(part);
                });

                child.stderr.on('data', (chunk) => {
                    stderrLines.push(chunk.toString('utf8'));
                });

                child.on('error', reject);

                child.on('close', (code) => {
                    if (lineBuffer) handleLine(lineBuffer);
                    if (code === 0) {
                        resolve();
                    } else {
                        reject(new Error(stderrLines.join('').trim() || `yt-dlp salió con código ${code}`));
                    }
                });
            });

            await updateStatus(`📤 *Enviando a WhatsApp...*\n${renderProgressBar(100)}`);

            const titleLine = stdoutLines.find(l => l.startsWith('TITLE:'));
            const mediaTitle = titleLine ? titleLine.replace('TITLE:', '').trim() : '';

            const files = await fs.readdir(tempDir);
            const mediaFile = files.find(f => f.startsWith('media.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));

            if (!mediaFile) {
                await updateStatus('❌ No se encontraron resultados para descargar.');
                return;
            }

            const fullMediaPath = path.join(tempDir, mediaFile);
            const stat = await fs.stat(fullMediaPath);
            const sendAsDocument = opts.asDoc || stat.size > AUTO_DOC_THRESHOLD;
            const safeFileName = (mediaTitle || 'descarga').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);

            if (sendAsDocument) {
                const mime = opts.audioOnly ? 'audio/mpeg' : 'video/mp4';
                const fileName = opts.audioOnly ? `${safeFileName}.mp3` : `${safeFileName}_${opts.quality}p.mp4`;
                await sock.sendMessage(jid, { document: { url: fullMediaPath }, mimetype: mime, fileName }, { quoted: msg });
            } else if (opts.audioOnly) {
                await sock.sendMessage(jid, { audio: { url: fullMediaPath }, mimetype: 'audio/mpeg', ptt: opts.ptt }, { quoted: msg });
            } else {
                const caption = mediaTitle
                    ? `🎬 *${mediaTitle}* (${opts.quality}p)`
                    : `Aquí tienes tu descarga (${opts.quality}p). 📥`;
                await sock.sendMessage(jid, { video: { url: fullMediaPath }, caption }, { quoted: msg });
            }

            if (statusMsg?.key) {
                await sock.sendMessage(jid, { delete: statusMsg.key }).catch(() => {});
            }
        } catch (e) {
            if (e.code === 'ENOENT') {
                const errText = '❌ yt-dlp no está instalado. Reinicia el bot con start.bat o start.sh para instalarlo.';
                if (statusMsg?.key) return updateStatus(errText);
                return sock.sendMessage(jid, { text: errText }, { quoted: msg });
            }
            console.error('❌ Error en !download:', e.message || e);
            const failText = '❌ Error al buscar o descargar el contenido.';
            if (statusMsg?.key) {
                await updateStatus(failText);
            } else {
                await sock.sendMessage(jid, { text: failText }, { quoted: msg });
            }
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }
};
