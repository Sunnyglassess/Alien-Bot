import { spawn, execFileSync } from 'child_process';
import ffmpegStatic from 'ffmpeg-static';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const isWindows = process.platform === 'win32';
const isTermux = process.env.PREFIX?.includes('com.termux');
const AUTO_DOC_THRESHOLD = 64 * 1024 * 1024;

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

const renderProgressBar = (percent) => {
    const clamped = Math.max(0, Math.min(100, percent));
    const filled = Math.round(clamped / 10);
    const empty = 10 - filled;
    return `[${'█'.repeat(filled)}${'░'.repeat(empty)}] ${Math.round(clamped)}\%`; };  const parseDownloadOptions = (m) => { const text = ( m?.conversation \vert{}\vert{} m?.extendedTextMessage?.text \vert{}\vert{} m?.imageMessage?.caption \vert{}\vert{} m?.videoMessage?.caption \vert{}\vert{} m?.documentMessage?.caption \vert{}\vert{} '' ).trim();  const tokens = text.split(/\s+/).slice(1); const opts = { url: null, query: '', quality: 720, audioOnly: false, ptt: false, mute: false, asDoc: false, start: null, end: null };  const queryParts = [];  for (let i = 0; i < tokens.length; i++) { const raw = tokens[i]; const lower = raw.toLowerCase();  if (/^https?:\/\//i.test(raw)) { opts.url = raw; continue; }  const resMatch = lower.match(/^(144\vert{}240\vert{}360\vert{}480\vert{}720\vert{}1080\vert{}1440\vert{}2160)p?$/); if (resMatch) { opts.quality = Number(resMatch[1]); continue; }  if (lower === '4k') { opts.quality = 2160; continue; }  if (lower === '2k') { opts.quality = 1440; continue; }  if (lower === '-a' \vert{}\vert{} lower === '-mp3' \vert{}\vert{} lower === '--audio') { opts.audioOnly = true; continue; }  if (lower === '-ptt' \vert{}\vert{} lower === '-vn' \vert{}\vert{} lower === '--voice') { opts.audioOnly = true; opts.ptt = true; continue; }  if (lower === '-mute' \vert{}\vert{} lower === '-na' \vert{}\vert{} lower === '--no-audio') { opts.mute = true; continue; }  if (lower === '-doc' \vert{}\vert{} lower === '-d' \vert{}\vert{} lower === '--document') { opts.asDoc = true; continue; }  if ((lower === '-ss' \vert{}\vert{} lower === '--start') && tokens[i + 1]) { opts.start = tokens[++i]; continue; }  if ((lower === '-to' \vert{}\vert{} lower === '--end') && tokens[i + 1]) { opts.end = tokens[++i]; continue; }  queryParts.push(raw); }  opts.query = queryParts.join(' ').trim();  if (!opts.url && !opts.query) { const quoted = m?.extendedTextMessage?.contextInfo?.quotedMessage; const qText = ( quoted?.conversation \vert{}\vert{} quoted?.extendedTextMessage?.text \vert{}\vert{} quoted?.imageMessage?.caption \vert{}\vert{} quoted?.videoMessage?.caption \vert{}\vert{} '' ).trim(); const match = qText.match(/https?:\/\/[^\s]+/i); if (match) { opts.url = match[0]; } else if (qText) { opts.query = qText; } }  return opts; };  export default { name: 'download', aliases: ['dl', 'yt'], execute: async (sock, msg, jid) => { const opts = parseDownloadOptions(msg.message); const target = opts.url \vert{}\vert{} (opts.query ? `ytsearch1:${opts.query}` : null);

        if (!target) {
            return sock.sendMessage(
                jid,
                { text: '⚠️ Envía un enlace o el nombre a buscar.\nEj: !yt time to pretend\nEj: !dl https://... 720\nOpciones: 1080/720/480/360, -a (mp3), -ptt (nota de voz), -mute (sin audio), -doc (documento), -ss 00:10 -to 00:30' },
                { quoted: msg }
            );
        }

        const tempDir = path.join(os.tmpdir(), 'alien-dl-' + Date.now());
        const ytDlpBin = resolveYtDlp();
        const ffmpegBin = resolveFfmpeg();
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
                { text: `🔍 *Buscando y preparando...*\n${renderProgressBar(0)}` },
                { quoted: msg }
            );

            const args = [
                '--no-playlist',
                '--no-warnings',
                '--newline',
                '--progress',
                '--progress-template', 'download:PROG|%(progress.status)s|%(progress._percent_str)s|%(progress._total_bytes_str)s|%(progress._total_bytes_estimate_str)s|%(progress._speed_str)s|%(progress.fragment_index)s|%(progress.fragment_count)s',
                '--progress-template', 'postprocess:POST|%(progress.status)s',
                '--print', 'after_move:TITLE:%(title)s'
            ];

            if (ffmpegBin) {
                args.push('--ffmpeg-location', ffmpegBin);
            }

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
                    '-f', `bestvideo[ext=mp4][height<=${opts.quality}]/bestvideo[height<=${opts
