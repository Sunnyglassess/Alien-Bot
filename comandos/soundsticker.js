import { Sticker } from 'wa-sticker-formatter';
import { downloadMediaMessage, prepareWAMessageMedia, generateWAMessageFromContent } from '@whiskeysockets/baileys';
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

const unwrap = (m) => m?.ephemeralMessage?.message || m?.viewOnceMessage?.message || m?.viewOnceMessageV2?.message || m;
const MAX_BYTES = 1000 * 1024;
const MAX_DURATION = 25;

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

const transcodeStep = async (ffmpegBin, inputPath, outputPath, duration, fps, scale, isDeformed) => {
    const scaleFilter = isDeformed ? `scale=${scale}:${scale}:flags=lanczos` : `scale=${scale}:-2:flags=lanczos`;
    const args = [
        '-y',
        '-t', String(duration),
        '-i', inputPath,
        '-vf', `fps=${fps},${scaleFilter}`,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '28',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '40k',
        '-ac', '1',
        '-ar', '24000',
        outputPath
    ];
    await execFileAsync(ffmpegBin, args, { windowsHide: true });
    return fs.readFile(outputPath);
};

const buildSoundSticker = async (buffer, pack, author, quality, fps, maxDuration) => {
    return new Sticker(buffer, {
        pack,
        author,
        quality,
        fps,
        maxDuration,
        maxSize: MAX_BYTES
    }).toSoundSticker();
};

export default {
    name: 'soundsticker',
    aliases: ['sa'],
    execute: async (sock, msg, jid) => {
        const args = getArgs(msg.message);
        const isDeformed = args.includes('-d');
        const quoted = unwrap(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
        const content = quoted || msg.message;
        const hasMedia = content?.videoMessage || content?.documentMessage?.mimetype?.includes('video');

        if (!hasMedia) {
            return sock.sendMessage(jid, { text: '⚠️ Responde a un video con !soundsticker' }, { quoted: msg });
        }

        const tempDir = path.join(os.tmpdir(), 'alien-sa-' + Date.now());
        const pack = `Hecho por ${msg.pushName || 'User'}`;
        const author = 'AlienBot: By San!';
        const ffmpegBin = resolveFfmpeg();

        try {
            const targetMsg = quoted ? { key: msg.key, message: content } : msg;
            const videoBuffer = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger: console });

            let soundSticker = null;
            let lastStepError = null;

            if (!isDeformed) {
                try {
                    const initial = await buildSoundSticker(videoBuffer, pack, author, 45, 12, MAX_DURATION);
                    const totalSize = (initial.sticker?.length || 0) + (initial.audio?.length || 0);
                    if (totalSize > 0 && totalSize <= MAX_BYTES) {
                        soundSticker = initial;
                    }
                } catch (err) {
                    lastStepError = err;
                }
            }

            if (!soundSticker) {
                await fs.mkdir(tempDir, { recursive: true });
                const inputPath = path.join(tempDir, 'input.mp4');
                await fs.writeFile(inputPath, videoBuffer);

                const steps = [
                    { duration: 25, fps: 12, scale: 512, quality: 45 },
                    { duration: 25, fps: 10, scale: 320, quality: 32 },
                    { duration: 25, fps: 8, scale: 260, quality: 22 },
                    { duration: 25, fps: 6, scale: 220, quality: 14 },
                    { duration: 22, fps: 6, scale: 200, quality: 12 },
                    { duration: 18, fps: 6, scale: 200, quality: 12 },
                    { duration: 15, fps: 6, scale: 200, quality: 12 },
                    { duration: 12, fps: 6, scale: 180, quality: 10 },
                    { duration: 9, fps: 6, scale: 180, quality: 10 },
                    { duration: 6, fps: 5, scale: 160, quality: 8 },
                    { duration: 4, fps: 5, scale: 160, quality: 6 },
                    { duration: 2, fps: 5, scale: 150, quality: 5 }
                ];

                const activeSteps = isDeformed ? steps : steps.slice(1);

                for (let i = 0; i < activeSteps.length; i++) {
                    const step = activeSteps[i];
                    const stepOut = path.join(tempDir, `step_${i}.mp4`);
                    try {
                        const processedBuffer = await transcodeStep(ffmpegBin, inputPath, stepOut, step.duration, step.fps, step.scale, isDeformed);
                        const candidate = await buildSoundSticker(processedBuffer, pack, author, step.quality, step.fps, step.duration);
                        const totalSize = (candidate.sticker?.length || 0) + (candidate.audio?.length || 0);
                        if (totalSize > 0 && totalSize <= MAX_BYTES) {
                            soundSticker = candidate;
                            break;
                        }
                    } catch (err) {
                        lastStepError = err;
                    }
                }
            }

            if (!soundSticker) {
                console.error('❌ Error en !soundsticker (no se pudo comprimir o sin audio):', lastStepError || 'Tamaño excedido');
                return sock.sendMessage(jid, { text: '❌ No se pudo comprimir el video por debajo de 1 MB o no tiene pista de audio.' }, { quoted: msg });
            }

            const upload = { upload: sock.waUploadToServer };
            const { audioMessage } = await prepareWAMessageMedia({
                audio: soundSticker.audio,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: false,
                seconds: soundSticker.seconds
            }, upload);
            const { stickerMessage } = await prepareWAMessageMedia({
                sticker: soundSticker.sticker,
                isAnimated: true,
                width: soundSticker.width,
                height: soundSticker.height
            }, upload);

            const contentMsg = {
                audioStickerMessage: {
                    message: {
                        stickerMessage: {
                            ...stickerMessage,
                            audioMessage: {
                                ...audioMessage,
                                waveform: soundSticker.waveform
                            }
                        }
                    }
                }
            };

            const waMsg = generateWAMessageFromContent(jid, contentMsg, { userJid: sock.user.id });
            await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id });
            if (sock.saveToStore) {
                sock.saveToStore(waMsg.key.id, waMsg.message);
            }
        } catch (e) {
            console.error('❌ Error en !soundsticker:', e);
            await sock.sendMessage(jid, { text: '❌ Error. Asegúrate de que el video tenga audio válido.' }, { quoted: msg });
        } finally {
            await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }
};