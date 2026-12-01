import { downloadContentFromMessage } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import ffmpegStatic from 'ffmpeg-static';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const execFileAsync = promisify(execFile);
const isTermux = process.env.PREFIX?.includes('com.termux');
const isWindows = process.platform === 'win32';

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

const findSystemFfmpegWindows = () => {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const commonDirs = [
        path.join(localAppData, 'Microsoft', 'WinGet', 'Packages'),
        'C:\\ffmpeg',
        path.join(programFiles, 'ffmpeg')
    ];
    for (const baseDir of commonDirs) {
        const found = searchFfmpegInDir(baseDir, 0);
        if (found) return found;
    }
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
        const sysBin = findSystemFfmpegWindows();
        if (sysBin) return sysBin;
    }
    return 'ffmpeg';
};

const unwrap = (m) => {
    if (!m || typeof m !== 'object') return m;
    if (m.ephemeralMessage?.message) return unwrap(m.ephemeralMessage.message);
    if (m.viewOnceMessage?.message) return unwrap(m.viewOnceMessage.message);
    if (m.viewOnceMessageV2?.message) return unwrap(m.viewOnceMessageV2.message);
    if (m.viewOnceMessageV2Extension?.message) return unwrap(m.viewOnceMessageV2Extension.message);
    if (m.documentWithCaptionMessage?.message) return unwrap(m.documentWithCaptionMessage.message);
    if (m.associatedChildMessage?.message) return unwrap(m.associatedChildMessage.message);
    return m;
};

const getArgs = (m) => {
    const text = (
        m?.conversation ||
        m?.extendedTextMessage?.text ||
        m?.imageMessage?.caption ||
        m?.videoMessage?.caption ||
        m?.documentMessage?.caption ||
        ''
    ).trim();
    return text.split(/\s+/).slice(1).map(a => a.toLowerCase());
};

const extractContextInfo = (m) => {
    if (!m || typeof m !== 'object') return null;
    if (m.contextInfo) return m.contextInfo;
    for (const key of Object.keys(m)) {
        if (m[key] && typeof m[key] === 'object' && m[key].contextInfo) {
            return m[key].contextInfo;
        }
    }
    return null;
};

const findSticker = (obj, visited = new Set()) => {
    if (!obj || typeof obj !== 'object' || visited.has(obj)) return null;
    visited.add(obj);
    if (obj.stickerMessage) return obj.stickerMessage;
    for (const key of Object.keys(obj)) {
        if (key === 'contextInfo') continue;
        const found = findSticker(obj[key], visited);
        if (found) return found;
    }
    return null;
};

const findAudioNode = (obj, visited = new Set()) => {
    if (!obj || typeof obj !== 'object' || visited.has(obj)) return null;
    visited.add(obj);
    if (obj.audioMessage && typeof obj.audioMessage === 'object') {
        return obj.audioMessage;
    }
    if (obj.mediaKey && (obj.mimetype?.includes('audio') || obj.waveform || obj.ptt !== undefined || obj.seconds !== undefined)) {
        return obj;
    }
    for (const key of Object.keys(obj)) {
        if (key === 'contextInfo' || key === 'mediaKey' || key === 'waveform' || key === 'fileSha256' || key === 'fileEncSha256') continue;
        const found = findAudioNode(obj[key], visited);
        if (found) return found;
    }
    return null;
};

const normalizeBufferField = (field) => {
    if (!field) return field;
    if (Buffer.isBuffer(field)) return field;
    if (field instanceof Uint8Array) return Buffer.from(field);
    if (typeof field === 'string') return Buffer.from(field, 'base64');
    if (field.type === 'Buffer' && Array.isArray(field.data)) return Buffer.from(field.data);
    if (typeof field === 'object') return Buffer.from(Object.values(field));
    return field;
};

export default {
    name: 'tovideo',
    aliases: [],
    execute: async (sock, msg, jid) => {
        const args = getArgs(msg.message);
        const muteAudio = args.includes('-na') || args.includes('-mute');
        const contextInfo = extractContextInfo(msg.message);
        const stanzaId = contextInfo?.stanzaId;
        const quoted = unwrap(contextInfo?.quotedMessage);
        const storedMsg = stanzaId && sock.msgStore ? unwrap(sock.msgStore.get(stanzaId)) : null;
        const content = storedMsg || quoted || msg.message;

        const stickerMsg = findSticker(content) || findSticker(quoted);
        if (!stickerMsg) {
            return sock.sendMessage(jid, { text: '⚠️ Responde a un sticker con este comando.' }, { quoted: msg });
        }

        const audioNode = !muteAudio
            ? (findAudioNode(storedMsg) || findAudioNode(quoted) || findAudioNode(msg.message))
            : null;

        const tempDir = path.join(os.tmpdir(), 'alien-vid-' + Date.now());
        const ffmpegBin = resolveFfmpeg();

        try {
            const stream = await downloadContentFromMessage(stickerMsg, 'sticker');
            let buffer = Buffer.from([]);
            for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);

            const meta = await sharp(buffer).metadata();
            const pages = meta.pages || 1;
            if (pages <= 1) {
                return sock.sendMessage(jid, { text: '⚠️ El sticker es estático, no se puede hacer video.' }, { quoted: msg });
            }

            await fs.mkdir(tempDir, { recursive: true });

            for (let i = 0; i < pages; i++) {
                const framePath = path.join(tempDir, `frame_${String(i).padStart(4, '0')}.png`);
                await sharp(buffer, { page: i })
                    .flatten({ background: '#000000' })
                    .png()
                    .toFile(framePath);
            }

            const avgDelay = Array.isArray(meta.delay) && meta.delay.length > 0
                ? meta.delay.reduce((a, b) => a + b, 0) / meta.delay.length
                : 66;
            const fps = Math.max(1, Math.min(60, Math.round(1000 / (avgDelay || 66))));

            const inputPattern = path.join(tempDir, 'frame_%04d.png');
            const tempOut = path.join(tempDir, 'output.mp4');

            const ffmpegArgs = [
                '-y',
                '-framerate', String(fps),
                '-i', inputPattern
            ];

            let audioAttached = false;
            if (audioNode && audioNode.mediaKey) {
                try {
                    const preparedNode = {
                        ...audioNode,
                        mediaKey: normalizeBufferField(audioNode.mediaKey),
                        fileSha256: normalizeBufferField(audioNode.fileSha256),
                        fileEncSha256: normalizeBufferField(audioNode.fileEncSha256)
                    };

                    const audioStream = await downloadContentFromMessage(preparedNode, 'audio');
                    let audioBuffer = Buffer.from([]);
                    for await (const chunk of audioStream) audioBuffer = Buffer.concat([audioBuffer, chunk]);

                    if (audioBuffer.length > 0) {
                        const audioPath = path.join(tempDir, 'audio.ogg');
                        await fs.writeFile(audioPath, audioBuffer);
                        ffmpegArgs.push(
                            '-i', audioPath,
                            '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
                            '-c:v', 'libx264',
                            '-preset', 'ultrafast',
                            '-pix_fmt', 'yuv420p',
                            '-c:a', 'aac',
                            '-b:a', '128k',
                            '-shortest',
                            tempOut
                        );
                        audioAttached = true;
                    }
                } catch {}
            }

            if (!audioAttached) {
                ffmpegArgs.push(
                    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
                    '-c:v', 'libx264',
                    '-preset', 'ultrafast',
                    '-pix_fmt', 'yuv420p',
                    tempOut
                );
            }

            await execFileAsync(ffmpegBin, ffmpegArgs, { windowsHide: true });

            const videoBuffer = await fs.readFile(tempOut);
            await sock.sendMessage(jid, { video: videoBuffer, caption: 'Aquí tienes tu video. 🎬' }, { quoted: msg });
        } catch (e) {
            console.error('❌ Error en !tovideo:', e);
            await sock.sendMessage(jid, { text: '❌ Error al convertir el sticker a video.' }, { quoted: msg });
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }
};