import { spawn, execFileSync } from 'child_process';
import ffmpegStatic from 'ffmpeg-static';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const isWindows = process.platform === 'win32';
const isTermux = Boolean(process.env.PREFIX && process.env.PREFIX.includes('com.termux'));
const AUTO_DOC_THRESHOLD = 100 * 1024 * 1024;
const BUFFER_READ_THRESHOLD = 35 * 1024 * 1024;
const MAX_DOWNLOAD_SIZE = '250M';

const isValidBinary = (filePath, minSize = 25000000) => {
    try {
        if (!filePath || !fsSync.existsSync(filePath)) return false;
        const stat = fsSync.statSync(filePath);
        if (!stat.isFile() || stat.size < minSize) return false;
        if (isWindows) {
            const fd = fsSync.openSync(filePath, 'r');
            try {
                const dosHeader = Buffer.alloc(64);
                fsSync.readSync(fd, dosHeader, 0, 64, 0);
                if (dosHeader[0] !== 0x4d || dosHeader[1] !== 0x5a) return false;
                const peOffset = dosHeader.readUInt32LE(60);
                if (peOffset <= 0 || peOffset > 4096) return false;
                const peHeader = Buffer.alloc(6);
                fsSync.readSync(fd, peHeader, 0, 6, peOffset);
                if (peHeader[0] !== 0x50 || peHeader[1] !== 0x45 || peHeader[2] !== 0 || peHeader[3] !== 0) return false;
                const machine = peHeader.readUInt16LE(4);
                if (machine !== 0x8664 && machine !== 0x014c) return false;
            } finally {
                fsSync.closeSync(fd);
            }
        }
        return true;
    } catch {
        return false;
    }
};

const searchFfmpegInDir = (dir, depth = 0) => {
    if (depth > 3 || !dir || !fsSync.existsSync(dir)) return null;
    try {
        for (const entry of fsSync.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isFile() && entry.name.toLowerCase() === 'ffmpeg.exe') {
                if (isValidBinary(full, 25000000)) return full;
            } else if (entry.isDirectory()) {
                const found = searchFfmpegInDir(full, depth + 1);
                if (found) return found;
            }
        }
    } catch {}
    return null;
};

const resolveFfmpeg = () => {
    if (!isTermux && isValidBinary(ffmpegStatic, 25000000)) return ffmpegStatic;
    if (isWindows) {
        try {
            const out = execFileSync('where', ['ffmpeg'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
            const candidates = out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            for (const candidate of candidates) {
                if (isValidBinary(candidate, 25000000)) return candidate;
            }
        } catch {}
        const localAppData = process.env.LOCALAPPDATA || '';
        const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
        const dirs = [
            path.join(localAppData, 'Microsoft', 'WinGet', 'Packages'),
            'C:\\ffmpeg',
            path.join(programFiles, 'ffmpeg')
        ];
        for (const baseDir of dirs) {
            const found = searchFfmpegInDir(baseDir, 0);
            if (found) return found;
        }
    }
    return null;
};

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

const resolveCookiesFile = () => {
    const cookiesPath = path.join(process.cwd(), 'cookies.txt');
    return fsSync.existsSync(cookiesPath) ? cookiesPath : null;
};

const renderProgressBar = (percent) => {
    const clamped = Math.max(0, Math.min(100, percent));
    const filled = Math.round(clamped / 10);
    const empty = 10 - filled;
    return '[' + '\u2588'.repeat(filled) + '\u2591'.repeat(empty) + '] ' + Math.round(clamped) + '%';
};

const parseDownloadOptions = (m) => {
    const text = (
        (m && m.conversation) ||
        (m && m.extendedTextMessage && m.extendedTextMessage.text) ||
        (m && m.imageMessage && m.imageMessage.caption) ||
        (m && m.videoMessage && m.videoMessage.caption) ||
        (m && m.documentMessage && m.documentMessage.caption) ||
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
        const quoted = m && m.extendedTextMessage && m.extendedTextMessage.contextInfo && m.extendedTextMessage.contextInfo.quotedMessage;
        const qText = (
            (quoted && quoted.conversation) ||
            (quoted && quoted.extendedTextMessage && quoted.extendedTextMessage.text) ||
            (quoted && quoted.imageMessage && quoted.imageMessage.caption) ||
            (quoted && quoted.videoMessage && quoted.videoMessage.caption) ||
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

const sendMediaSafely = async (sock, jid, content, quotedMsg) => {
    try {
        return await sock.sendMessage(jid, content, { quoted: quotedMsg });
    } catch (err) {
        const isMediaUploadErr = String(err?.message || '').includes('Media upload failed') || err?.output?.statusCode === 500;
        if (!isMediaUploadErr) throw err;

        if (typeof sock.refreshMediaConn === 'function') {
            await sock.refreshMediaConn(true).catch(() => {});
        }
        await new Promise((r) => setTimeout(r, 1500));
        return await sock.sendMessage(jid, content, { quoted: quotedMsg });
    }
};

export default {
    name: 'download',
    aliases: ['dl', 'yt'],
    execute: async (sock, msg, jid) => {
        const opts = parseDownloadOptions(msg.message);
        const target = opts.url || (opts.query ? 'ytsearch1:' + opts.query : null);

        if (!target) {
            return sock.sendMessage(
                jid,
                { text: '\u26a0\ufe0f Env\u00eda un enlace o el nombre a buscar.\nEj: !yt time to pretend\nEj: !dl https://... 720\nOpciones: 1080/720/480/360, -a (mp3), -ptt (nota de voz), -mute (sin audio), -doc (documento), -ss 00:10 -to 00:30' },
                { quoted: msg }
            );
        }

        const tempDir = path.join(os.tmpdir(), 'alien-dl-' + Date.now());
        const ytDlpBin = resolveYtDlp();
        const ffmpegBin = resolveFfmpeg();
        const cookiesFile = resolveCookiesFile();
        let statusMsg = null;

        const updateStatus = async (text) => {
            if (!statusMsg || !statusMsg.key) return;
            await sock.sendMessage(jid, { text, edit: statusMsg.key }).catch(() => {});
        };

        try {
            await fs.mkdir(tempDir, { recursive: true });
            const outTemplate = path.join(tempDir, 'media.%(ext)s');

            statusMsg = await sock.sendMessage(
                jid,
                { text: '\ud83d\udd0d *Buscando y preparando...*\n' + renderProgressBar(0) },
                { quoted: msg }
            );

            const args = [
                '--no-playlist',
                '--no-warnings',
                '--newline',
                '--max-filesize', MAX_DOWNLOAD_SIZE,
                '--concurrent-fragments', '4',
                '--progress',
                '--progress-template', 'download:PROG|%(progress.status)s|%(progress._percent_str)s|%(progress._total_bytes_str)s|%(progress._total_bytes_estimate_str)s|%(progress._speed_str)s|%(progress.fragment_index)s|%(progress.fragment_count)s',
                '--progress-template', 'postprocess:POST|%(progress.status)s',
                '--print', 'after_move:META|%(title)s|%(duration)s'
            ];

            if (ffmpegBin) {
                args.push('--ffmpeg-location', ffmpegBin);
            }

            if (cookiesFile) {
                args.push('--cookies', cookiesFile);
            }

            if (opts.start || opts.end) {
                const startVal = opts.start || '0';
                const endVal = opts.end || 'inf';
                args.push('--download-sections', '*' + startVal + '-' + endVal);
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
                    '-S', `res:${opts.quality},vcodec:h264,ext:mp4`,
                    '-f', 'bv*/b',
                    '--postprocessor-args', 'ffmpeg:-an',
                    '--merge-output-format', 'mp4',
                    '-o', outTemplate,
                    target
                );
            } else {
                args.push(
                    '-S', `res:${opts.quality},vcodec:h264,acodec:aac,ext:mp4`,
                    '-f', 'bv*+ba/b',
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
                let lineBuffer = '';
                let streamIndex = 0;
                let lastStreamPercent = 0;
                let postProcessing = false;

                const isDualStream = !opts.audioOnly && !opts.mute;

                const handleLine = (line) => {
                    const clean = line.trim();
                    if (!clean) return;
                    stdoutLines.push(clean);

                    if (clean.startsWith('[download] Destination:')) {
                        streamIndex++;
                        lastStreamPercent = 0;
                        return;
                    }

                    if (clean.startsWith('POST|') && !postProcessing) {
                        postProcessing = true;
                        updateStatus('\u2699\ufe0f *Procesando archivo...*\n' + renderProgressBar(98));
                        return;
                    }

                    if (clean.startsWith('PROG|')) {
                        const parts = clean.split('|');
                        const status = parts[1];
                        const pctStr = parts[2];
                        const totalStr = parts[3];
                        const estStr = parts[4];
                        const speedStr = parts[5];
                        const fragIdxStr = parts[6];
                        const fragCntStr = parts[7];

                        const fragIdx = parseInt(fragIdxStr, 10);
                        const fragCnt = parseInt(fragCntStr, 10);
                        const rawPct = parseFloat((pctStr || '').replace('%', '').trim());

                        let streamPct = null;
                        if (!Number.isNaN(fragCnt) && fragCnt > 0 && !Number.isNaN(fragIdx)) {
                            streamPct = (fragIdx / fragCnt) * 100;
                        } else if (!Number.isNaN(rawPct)) {
                            streamPct = rawPct;
                        }

                        if (status === 'finished') {
                            streamPct = 100;
                        }

                        if (streamPct === null) return;
                        streamPct = Math.max(lastStreamPercent, Math.min(100, streamPct));
                        lastStreamPercent = streamPct;

                        let overallPct;
                        if (isDualStream) {
                            overallPct = streamIndex <= 1
                                ? streamPct * 0.8
                                : 80 + (streamPct * 0.15);
                        } else {
                            overallPct = streamPct * 0.95;
                        }

                        const now = Date.now();
                        if (now - lastEditTime >= 1800) {
                            lastEditTime = now;
                            const bar = renderProgressBar(overallPct);
                            const candidates = [totalStr, estStr].map(v => (v || '').trim());
                            const sizeText = candidates.find(v => v && v !== 'NA' && v !== 'N/A' && !v.startsWith('712')) || '';
                            const speedText = speedStr && !speedStr.includes('NA') && !speedStr.includes('Unknown') ? speedStr.trim() : '';
                            const details = [sizeText, speedText].filter(Boolean).join(' - ');
                            updateStatus('\ud83d\udce5 *Descargando...*\n' + bar + (details ? '\n\u26a1 ' + details : ''));
                        }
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
                        const fullErr = stderrLines.join('').trim() || stdoutLines.slice(-10).join('\n').trim() || ('yt-dlp salio con codigo ' + code);
                        reject(new Error(fullErr));
                    }
                });
            });

            await updateStatus('\ud83d\udce4 *Enviando a WhatsApp...*\n' + renderProgressBar(100));

            const metaLine = stdoutLines.find(l => l.startsWith('META|'));
            const metaParts = metaLine ? metaLine.split('|') : [];
            const mediaTitle = (metaParts[1] || '').trim();
            const durationSec = parseInt(metaParts[2], 10);

            const files = await fs.readdir(tempDir);
            const mediaFile = files.find(f => f.startsWith('media.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));

            if (!mediaFile) {
                if (stdoutLines.some(l => l.includes('File is larger than max-filesize'))) {
                    await updateStatus(`\u274c El archivo supera el l\u00edmite m\u00e1ximo de ${MAX_DOWNLOAD_SIZE}.`);
                    return;
                }
                console.error('❌ Error en !download: No se encontró archivo descargado. Salida:', stdoutLines.join('\n'));
                await updateStatus('\u274c No se encontraron resultados para descargar.');
                return;
            }

            const fullMediaPath = path.join(tempDir, mediaFile);
            const stat = await fs.stat(fullMediaPath);
            const sendAsDocument = opts.asDoc || stat.size > AUTO_DOC_THRESHOLD;
            const safeFileName = (mediaTitle || 'descarga').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
            const mediaSource = stat.size <= BUFFER_READ_THRESHOLD
                ? await fs.readFile(fullMediaPath)
                : { url: fullMediaPath };

            if (sendAsDocument) {
                const mime = opts.audioOnly ? 'audio/mpeg' : 'video/mp4';
                const fileName = opts.audioOnly ? safeFileName + '.mp3' : safeFileName + '_' + opts.quality + 'p.mp4';
                await sendMediaSafely(sock, jid, { document: mediaSource, mimetype: mime, fileName }, msg);
            } else if (opts.audioOnly) {
                try {
                    await sendMediaSafely(sock, jid, {
                        audio: mediaSource,
                        mimetype: 'audio/mpeg',
                        ptt: opts.ptt,
                        seconds: !Number.isNaN(durationSec) ? durationSec : undefined
                    }, msg);
                } catch {
                    await sendMediaSafely(sock, jid, {
                        document: mediaSource,
                        mimetype: 'audio/mpeg',
                        fileName: safeFileName + '.mp3'
                    }, msg);
                }
            } else {
                const caption = mediaTitle
                    ? '\ud83c\udfac *' + mediaTitle + '* (' + opts.quality + 'p)'
                    : 'Aqu\u00ed tienes tu descarga (' + opts.quality + 'p). \ud83d\udce5';
                try {
                    await sendMediaSafely(sock, jid, {
                        video: mediaSource,
                        caption,
                        mimetype: 'video/mp4',
                        seconds: !Number.isNaN(durationSec) ? durationSec : undefined
                    }, msg);
                } catch {
                    await sendMediaSafely(sock, jid, {
                        document: mediaSource,
                        mimetype: 'video/mp4',
                        fileName: safeFileName + '_' + opts.quality + 'p.mp4',
                        caption
                    }, msg);
                }
            }

            await updateStatus('Enviado');
        } catch (e) {
            console.error('\n❌ Error en !download:\n', e);
            if (e.code === 'ENOENT') {
                const errText = '\u274c yt-dlp no est\u00e1 instalado. Reinicia el bot con start.bat o start.sh para instalarlo.';
                if (statusMsg && statusMsg.key) return updateStatus(errText);
                return sock.sendMessage(jid, { text: errText }, { quoted: msg });
            }
            const errLine = (e.message || '').split('\n').filter(l => l.includes('ERROR:')).pop();
            const failText = '\u274c Error al descargar:\n' + (errLine || 'No se pudo obtener el archivo.');
            if (statusMsg && statusMsg.key) {
                await updateStatus(failText);
            } else {
                await sock.sendMessage(jid, { text: failText }, { quoted: msg });
            }
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }
};
