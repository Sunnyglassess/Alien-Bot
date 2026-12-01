import { downloadContentFromMessage } from '@whiskeysockets/baileys'; 

export default {
    name: 'toaudio',
    aliases: [],
    execute: async (sock, msg, jid) => {
        const stickerNode = msg.message?.audioStickerMessage?.message?.stickerMessage;
        if (!stickerNode || !stickerNode.audioMessage) {
            return sock.sendMessage(jid, { text: '⚠️ Responde a un Sticker con Audio con este comando.' }, { quoted: msg });
        }

        try {
            const audioStream = await downloadContentFromMessage(stickerNode.audioMessage, 'audio');
            let audioBuffer = Buffer.from([]);
            for await (const chunk of audioStream) audioBuffer = Buffer.concat([audioBuffer, chunk]);
            
            await sock.sendMessage(jid, { audio: audioBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
        } catch (e) {
            sock.sendMessage(jid, { text: '❌ Error al extraer el audio.' }, { quoted: msg });
        }
    }
};
