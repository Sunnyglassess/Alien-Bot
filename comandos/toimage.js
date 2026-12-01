import { downloadContentFromMessage } from '@whiskeysockets/baileys';
import sharp from 'sharp';

const unwrap = (m) => m?.ephemeralMessage?.message || m?.viewOnceMessage?.message || m?.viewOnceMessageV2?.message || m;

export default {
    name: 'toimage',
    aliases: [],
    execute: async (sock, msg, jid) => {
        const quoted = unwrap(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
        const content = quoted || msg.message;
        const stickerMsg = content?.stickerMessage || content?.audioStickerMessage?.message?.stickerMessage;
        if (!stickerMsg) return sock.sendMessage(jid, { text: '⚠️ Responde a un sticker con este comando.' }, { quoted: msg });

        try {
            const stream = await downloadContentFromMessage(stickerMsg, 'sticker');
            let buffer = Buffer.from([]);
            for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);

            const imageBuffer = await sharp(buffer).png().toBuffer();
            await sock.sendMessage(jid, { image: imageBuffer, caption: 'Aquí tienes tu imagen. 📸' }, { quoted: msg });
        } catch (e) {
            console.error('❌ Error en !toimage:', e);
            await sock.sendMessage(jid, { text: '❌ Error al convertir el sticker a imagen.' }, { quoted: msg });
        }
    }
};
