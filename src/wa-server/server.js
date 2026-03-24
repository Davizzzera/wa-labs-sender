const { 
  default: makeWASocket, 
  useMultiFileAuthState, 
  DisconnectReason, 
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  downloadMediaMessage,
  generateMessageID,
  generateWAMessageFromContent,
  prepareWAMessageMedia
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const pino = require('pino');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const axios = require('axios');

const DEBUG_LOG = path.join(__dirname, 'wa_debug.log');
function logDebug(msg) {
    const timestamp = new Date().toISOString();
    fs.appendFileSync(DEBUG_LOG, `[${timestamp}] ${msg}\n`);
}

/**
 * Robust JID Normalizer for Brazil 
 * Ensures: 55 prefix, @s.whatsapp.net suffix, and consistent 9th digit handling
 */
function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return jid;
    if (jid.includes('@g.us')) return jid;
    if (jid.includes('@newsletter')) return jid;
    
    // Extrai o número puro
    let num = jid.split('@')[0].replace(/\D/g, '');
    
    // Se for brasileiro (começa com 55 ou tem 10-11 dígitos)
    if (num.startsWith('55') || (num.length >= 10 && num.length <= 11)) {
        if (!num.startsWith('55')) num = '55' + num;
        
        // Normalização do nono dígito (opcional, mas vamos manter o JID como ele vem do Baileys para evitar desync)
        // O importante é o syncContact usar os últimos 8 dígitos na busca.
    }
    
    return `${num}@s.whatsapp.net`;
}

require('dotenv').config();
require('dotenv').config({ path: path.join(__dirname, '../../.env.local') });

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  console.error('\n[ERRO CRÍTICO] Chaves do Supabase não encontradas!');
  console.error('Certifique-se de que o arquivo .env.local existe na raiz do projeto.\n');
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Health Check
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Proto import for proper protobuf serialization
const { proto } = require('@whiskeysockets/baileys');

/**
 * Send message via Z-API REST endpoints.
 * Prioritizes Z-API if ZAPI_ENABLED is true in .env.local
 */
async function sendZApiMessage(jid, step) {
    const instanceId = process.env.ZAPI_INSTANCE_ID;
    const token = process.env.ZAPI_TOKEN;
    const baseUrl = `https://api.z-api.io/instances/${instanceId}/token/${token}`;
    
    const phone = jid.split('@')[0];
    const buttons = step.buttons || [];
    const message = step.text || '';
    const mediaUrl = step.mediaUrl;

    logDebug(`[Z-API] Attempting send to ${phone} (Buttons: ${buttons.length}, Media: ${!!mediaUrl})`);

    try {
        let endpoint = '/send-text';
        let payload = { phone, message };

        if (buttons.length > 0) {
            // Z-API Native Flow supports up to 10 buttons in buttonActions
            // It also supports mediaUrl as an optional header for the buttons
            endpoint = '/send-button-actions';
            payload.buttonActions = buttons.map(b => ({
                type: 'REPLY',
                label: b.text || b.title,
                id: b.id || `btn_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`
            }));
            
            if (mediaUrl) {
                payload.mediaUrl = mediaUrl;
            }
            
            // Adding a footer often helps WhatsApp Web render interactive messages better
            payload.footer = 'WA Labs Sender';
        } else if (mediaUrl) {
            const ext = mediaUrl.split('?')[0].split('.').pop().toLowerCase();
            if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
                endpoint = '/send-image';
                payload.image = mediaUrl;
                payload.caption = message;
            } else if (['mp4', 'mov'].includes(ext)) {
                endpoint = '/send-video';
                payload.video = mediaUrl;
                payload.caption = message;
            } else if (['mp3', 'ogg', 'wav'].includes(ext)) {
                endpoint = '/send-audio';
                payload.audio = mediaUrl;
            } else {
                endpoint = '/send-document';
                payload.document = mediaUrl;
                payload.extension = ext;
                payload.caption = message;
            }
        }

        const response = await axios.post(`${baseUrl}${endpoint}`, payload, { timeout: 30000 });
        console.log(`[Z-API] HTTP ${response.status} Success`);
        return { key: { id: response.data.messageId || `zapi_${Date.now()}` } };
    } catch (err) {
        logDebug(`[Z-API ERROR] ${err.response?.data?.message || err.message}`);
        throw err;
    }
}

/**
 * Send interactive message using nativeFlowMessage + quick_reply.
 * Uses proto.Message.InteractiveMessage.create() for correct protobuf serialization,
 * then relayMessage to bypass Baileys' internal validation.
 * Falls back to text-based buttons if the interactive send fails.
 */
async function sendInteractiveMessage(sock, jid, step) {
    const buttons = step.buttons || [];
    const bodyText = step.text || '';
    
    try {
        // 1. Build nativeFlowMessage buttons
        const nativeButtons = buttons.map(b => ({
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
                display_text: b.text || b.title,
                id: b.id || `btn_${Date.now()}`
            })
        }));

        // 2. Prepare header object
        let header = {
            title: '',
            subtitle: '',
            hasMediaAttachment: false
        };

        // 3. Handle media in header (if present)
        if (step.mediaUrl) {
            try {
                logDebug(`Downloading media (Interactive Header): ${step.mediaUrl}`);
                const response = await axios.get(step.mediaUrl, { responseType: 'arraybuffer', timeout: 30000 });
                const buffer = Buffer.from(response.data);
                const ext = step.mediaUrl.split('?')[0].split('.').pop().toLowerCase();

                if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
                    const uploaded = await prepareWAMessageMedia({ image: buffer }, { upload: sock.waUploadToServer });
                    header = {
                        imageMessage: uploaded.imageMessage,
                        hasMediaAttachment: true
                    };
                } else if (['mp4', 'mov'].includes(ext)) {
                    const uploaded = await prepareWAMessageMedia({ video: buffer }, { upload: sock.waUploadToServer });
                    header = {
                        videoMessage: uploaded.videoMessage,
                        hasMediaAttachment: true
                    };
                }
            } catch (mediaErr) {
                logDebug(`Media download failed: ${mediaErr.message}`);
            }
        }

        // 4. Build Full Message Structure using PLAIN OBJECTS (Crucial for Baileys generateWAMessageFromContent)
        const messageContent = {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2
                    },
                    interactiveMessage: {
                        body: { text: bodyText },
                        footer: { text: 'WA Labs Sender' },
                        header: header,
                        nativeFlowMessage: {
                            buttons: nativeButtons
                        }
                    }
                }
            }
        };

        const msg = await generateWAMessageFromContent(jid, messageContent, { userJid: sock.user.id });
        logDebug(`Relaying full interactive message (v2) to ${jid}`);
        await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;

        
    } catch (err) {
        // FALLBACK: Send as text with numbered options
        logDebug(`Interactive send FAILED (${err.message}), falling back to text buttons`);
        console.error('[INTERACTIVE FALLBACK]', err.message);
        
        const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
        let fallbackText = bodyText;
        if (buttons.length > 0) {
            fallbackText += '\n\n' + buttons.map((b, i) => 
                `${emojis[i] || `${i+1}.`} ${b.text || b.title}`
            ).join('\n');
        }

        let result;
        if (step.mediaUrl) {
            try {
                const response = await axios.get(step.mediaUrl, { responseType: 'arraybuffer', timeout: 30000 });
                const buffer = Buffer.from(response.data);
                result = await sock.sendMessage(jid, { image: buffer, caption: fallbackText });
            } catch (e2) {
                result = await sock.sendMessage(jid, { text: fallbackText });
            }
        } else {
            result = await sock.sendMessage(jid, { text: fallbackText });
        }
        return result;
    }
}

const instances = new Map();
const dbTimeout = (promise, ms = 5000) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('DB Timeout')), ms))]);

async function syncContact(instanceId, sock, remoteJid, pushName = null, lastMessage = null, lastMessageAt = null) {
  try {
    const isGroup = remoteJid.includes('@g.us');
    const canonicalJid = normalizeJid(remoteJid);
    
    // --- FIND EXISTING CONTACT ---
    // Use last 8 digits to find any variant of this number
    const rawDigits = canonicalJid.split('@')[0].replace(/\D/g, '');
    const base8 = rawDigits.slice(-8);
    
    let existingContact = null;
    
    if (!isGroup) {
      const { data: candidates } = await dbTimeout(supabase
        .from('contacts')
        .select('*')
        .eq('instance_id', instanceId)
        .ilike('remote_id', `%${base8}%`));
      
      if (candidates && candidates.length > 0) {
        // Filter out groups/newsletters that might accidentally match
        existingContact = candidates.find(c => 
          !c.remote_id.includes('@g.us') && 
          !c.remote_id.includes('@newsletter') &&
          !c.remote_id.includes('@lid')
        );
      }
    } else {
      // For groups, exact match only
      const { data } = await dbTimeout(supabase
        .from('contacts')
        .select('*')
        .match({ instance_id: instanceId, remote_id: remoteJid })
        .maybeSingle());
      existingContact = data;
    }

    let name = pushName || existingContact?.name;
    if (!name && !isGroup) {
      name = canonicalJid.split('@')[0];
    } else if (!name && isGroup) {
      name = 'Grupo WhatsApp';
    }
    
    // Use the EXISTING remote_id if found, otherwise use the canonical one
    const finalRemoteId = existingContact?.remote_id || canonicalJid;
    
    let profilePictureUrl = existingContact?.profile_picture_url;
    if (!profilePictureUrl && sock && !isGroup) {
      try {
        profilePictureUrl = await sock.profilePictureUrl(remoteJid, 'image').catch(() => null);
      } catch (e) {}
    }

    const upsertData = { 
      instance_id: instanceId, 
      remote_id: finalRemoteId,
      name,
      profile_picture_url: profilePictureUrl,
      updated_at: new Date().toISOString()
    };

    if (lastMessage) upsertData.last_message = lastMessage;
    if (lastMessageAt) upsertData.last_message_at = lastMessageAt;

    let contact;
    if (existingContact) {
      const { data, error } = await dbTimeout(supabase
        .from('contacts')
        .update(upsertData)
        .eq('id', existingContact.id)
        .select()
        .maybeSingle());
      if (error) throw error;
      contact = data;
    } else {
      const { data, error } = await dbTimeout(supabase
        .from('contacts')
        .insert(upsertData)
        .select()
        .maybeSingle());
      if (error) throw error;
      contact = data;
    }

    return contact;
  } catch (e) {
    console.error('Error syncing contact:', e);
    return null;
  }
}

async function syncInstanceStatus(instanceId, status, number = null, name = null) {
  try {
    const upsertData = { 
      id: instanceId, 
      status, 
      updated_at: new Date().toISOString()
    };
    if (number) upsertData.number = number;
    if (name) upsertData.name = name;

    const { error } = await supabase
      .from('instances')
      .upsert(upsertData, { onConflict: 'id' });
    if (error) console.error('Error syncing status to Supabase:', error.message);
  } catch (e) {
    console.error('Supabase sync error:', e);
  }
}

async function handleMessageUpsert(instanceId, msg, isNotify = true) {
  if (!msg || !msg.message || msg.key.remoteJid === 'status@broadcast') return;

  const rawJid = msg.key.remoteJid;
  const remoteJid = normalizeJid(rawJid);
  
  if (!remoteJid || remoteJid.includes('@lid') || remoteJid === 'status@broadcast') return;
  
  // Only log and process notify events as "New Message" for UI purposes
  if (isNotify) {
    logDebug(`Incoming NEW message event from ${remoteJid}`);
    console.log(`[${instanceId}] Incoming message from: ${remoteJid}`);
  }
  
  const fromMe = msg.key.fromMe;
  
  // Robust Body Extraction
  let body = '';
  if (msg.message?.conversation) body = msg.message.conversation;
  else if (msg.message?.extendedTextMessage?.text) body = msg.message.extendedTextMessage.text;
  else if (msg.message?.imageMessage?.caption) body = msg.message.imageMessage.caption;
  else if (msg.message?.videoMessage?.caption) body = msg.message.videoMessage.caption;
  else if (msg.message?.documentMessage?.caption) body = msg.message.documentMessage.caption;
  else if (msg.message?.buttonsResponseMessage?.selectedButtonId) body = msg.message.buttonsResponseMessage.selectedDisplayText || msg.message.buttonsResponseMessage.selectedButtonId;
  else if (msg.message?.listResponseMessage?.title) body = msg.message.listResponseMessage.title;
  else if (msg.message?.imageMessage) body = '[Imagem]';
  else if (msg.message?.videoMessage) body = '[Vídeo]';
  else if (msg.message?.audioMessage) body = '[Áudio]';
  else if (msg.message?.documentMessage) body = '[Documento]';
  else if (msg.message?.protocolMessage) return; // Ignore protocol messages
  else body = '[Mensagem]';
  
  console.log(`\n[${instanceId}] 📥 MENSAGEM RECEBIDA de ${remoteJid}: "${body}"`);

  const timestamp = new Date((msg.messageTimestamp || Date.now() / 1000) * 1000).toISOString();
  const socket = instances.get(instanceId);

  try {
    // 1. Upsert Contact/Sync
    const contact = await syncContact(instanceId, socket, remoteJid, msg.pushName, body, timestamp);

    if (!contact) {
      console.error(`[${instanceId}] Failed to sync contact for ${remoteJid}`);
      return;
    }

    console.log(`[${instanceId}] Saving message from ${remoteJid} (Contact ID: ${contact.id})`);

    // 2. Handle Media if present
    let mediaUrl = null;
    let mediaType = null;

    const messageType = Object.keys(msg.message || {})[0];
    if (['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage'].includes(messageType)) {
      try {
        console.log(`[${instanceId}] Downloading media: ${messageType}...`);
        const buffer = await downloadMediaMessage(msg, 'buffer', {});
        const fileName = `${instanceId}/${msg.key.id}_${Date.now()}`;
        mediaType = messageType.replace('Message', '');
        
        // Upload to Supabase Storage
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('chat-media')
          .upload(fileName, buffer, {
            contentType: msg.message[messageType].mimetype || 'application/octet-stream',
            upsert: true
          });

        if (uploadError) throw uploadError;

        // Get Public URL
        const { data: { publicUrl } } = supabase.storage
          .from('chat-media')
          .getPublicUrl(fileName);
        
        mediaUrl = publicUrl;
        console.log(`[${instanceId}] Media uploaded: ${mediaUrl}`);
      } catch (err) {
        console.error(`[${instanceId}] Error handling media:`, err.message);
      }
    }

    // 3. Save Message
    const { error: msgError } = await dbTimeout(supabase
      .from('messages')
      .upsert({
        id: msg.key.id,
        contact_id: contact.id,
        instance_id: instanceId,
        body: body || '',
        from_me: fromMe,
        timestamp: timestamp,
        media_url: mediaUrl,
        media_type: mediaType
      }, { onConflict: 'id' }));

    if (msgError) {
      logDebug(`ERROR saving message from ${remoteJid}: ${msgError.message}`);
      console.error(`[${instanceId}] Error saving message:`, msgError.message);
      return;
    }
    logDebug(`SUCCESS: Message from ${remoteJid} saved for contact ${contact.id}`);
    
    // 4. Fluxos Interativos / Gatilhos Automáticos
    if (msg.message?.buttonsResponseMessage || msg.message?.templateButtonReplyMessage) {
        const selectedId = msg.message?.buttonsResponseMessage?.selectedButtonId || msg.message?.templateButtonReplyMessage?.selectedId;
        console.log(`[${instanceId}] Button clicked: ${selectedId} from ${remoteJid}`);
        
        // Buscar sessão ativa de fluxo
        const { data: session } = await supabase.from('flow_sessions').select('*').eq('contact_remote_id', remoteJid).single();
        if (session && session.flow_id) {
            const { data: flow } = await supabase.from('message_flows').select('*').eq('id', session.flow_id).single();
            if (flow && flow.steps && flow.steps.executionMap) {
                const currentStep = flow.steps.executionMap[session.current_step_id || 'mother'];
                const nextStepId = currentStep?.triggers?.find(t => 
                    t.sourceHandle === selectedId || 
                    t.trigger?.toLowerCase() === selectedId?.toLowerCase()
                )?.target;
                
                if (nextStepId && flow.steps.executionMap[nextStepId]) {
                    const nextStep = flow.steps.executionMap[nextStepId];
                    console.log(`[${instanceId}] Progressing flow for ${remoteJid} to step: ${nextStepId}`);
                    
                    // Enviar próxima mensagem
                    const sock = instances.get(instanceId);
                    if (sock) {
                        // Prepare step for interactive message
                        // If it's a message node, text is in .text, but mother uses .variations
                        let bodyText = nextStep.text || '';
                        if (nextStep.variations && nextStep.variations.length > 0) {
                          bodyText = nextStep.variations[Math.floor(Math.random() * nextStep.variations.length)];
                        }

                        await sendInteractiveMessage(sock, remoteJid, { 
                          text: bodyText, 
                          buttons: nextStep.buttons,
                          mediaUrl: nextStep.mediaUrl 
                        });
                        
                        // Atualizar sessão
                        await supabase.from('flow_sessions').upsert({
                            contact_remote_id: remoteJid,
                            flow_id: flow.id,
                            current_step_id: nextStepId,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'contact_remote_id' });
                    }
                }
            }
        }
    }

    // 5. Emit real-time update via socket for instant UI response (ONLY for notify events)
    if (isNotify) {
        io.emit(`new_message-${instanceId}`, {
            id: msg.key.id,
            contact_id: contact.id,
            body: body,
            from_me: fromMe,
            timestamp: timestamp,
            media_url: mediaUrl,
            media_type: mediaType
        });
    }

  } catch (error) {
    console.error(`[${instanceId}] Unexpected error in handleMessageUpsert:`, error);
  }
}

async function connectToWhatsApp(instanceId) {
  const { state, saveCreds } = await useMultiFileAuthState(path.join(__dirname, `../../sessions/${instanceId}`));
  const version = [6, 12, 0]; // Hardcoded stable version to avoid hangs

  const sock = makeWASocket({
    version,
    printQRInTerminal: false,
    auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' }))
    },
    logger: pino({ level: 'silent' }),
    // Important for self-messages and group sync
    getMessage: async (key) => { return { conversation: '...' } } 
  });

  instances.set(instanceId, sock);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log(`[${instanceId}] QR Code generated`);
      io.emit(`qr-${instanceId}`, qr);
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      const isLoggedOut = statusCode === DisconnectReason.loggedOut;

      console.log(`[${instanceId}] Connection closed. Reconnecting: ${shouldReconnect}, LoggedOut: ${isLoggedOut}, Status: ${statusCode}`);
      
      if (isLoggedOut || statusCode === 401 || statusCode === 403 || statusCode === 408) {
        const reason = statusCode === 408 ? 'QR code timeout' : 'Auth failure/Logout';
        console.log(`[${instanceId}] Stopping reconnection: ${reason} (Status: ${statusCode})`);
        
        await syncInstanceStatus(instanceId, 'DISCONNECTED');
        
        if (isLoggedOut || statusCode === 401 || statusCode === 403) {
            const sessionPath = path.join(__dirname, '../../sessions', instanceId);
            if (fs.existsSync(sessionPath)) {
                fs.rmSync(sessionPath, { recursive: true, force: true });
            }
            console.log(`[${instanceId}] Session cleared.`);
        }
        
        instances.delete(instanceId);
        io.emit(`status-${instanceId}`, 'DISCONNECTED');
      } else if (shouldReconnect) {
        setTimeout(() => connectToWhatsApp(instanceId), 5000);
      }
    } else if (connection === 'open') {
      console.log(`[${instanceId}] Connection opened`);
      const number = jidNormalizedUser(sock.user.id).split('@')[0];
      const ownName = sock.user?.name || sock.user?.pushName || null;
      
      // Fetch existing name from DB first to avoid overwriting user manual name
      const { data: inst } = await supabase.from('instances').select('name').eq('id', instanceId).maybeSingle();
      const nameToUse = inst?.name || ownName;

      await syncInstanceStatus(instanceId, 'CONNECTED', number, nameToUse);
      io.emit(`status-${instanceId}`, 'CONNECTED');
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('contacts.upsert', async (contacts) => {
    for (const contact of contacts) {
      await syncContact(instanceId, sock, contact.id, contact.name || contact.notify);
    }
  });

  sock.ev.on('messaging-history.set', async ({ contacts }) => {
    if (contacts) {
      console.log(`[${instanceId}] Re-syncing ${contacts.length} contacts from history...`);
      // Sync in chunks of 5 to avoid overwhelming Supabase
      const chunk = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (v, i) => arr.slice(i * size, i * size + size));
      const chunks = chunk(contacts, 5);
      for (const batch of chunks) {
        await Promise.all(batch.map(c => syncContact(instanceId, sock, c.id, c.name || c.notify)));
      }
      console.log(`[${instanceId}] Finished re-syncing contacts.`);
    }
  });

  sock.ev.on('messages.upsert', async (ev) => {
    const { messages: msgs, type } = ev;
    logDebug(`messages.upsert event: type=${type}, count=${msgs?.length}`);
    
    for (const msg of msgs || []) {
      const fromMe = msg.key?.fromMe;
      const remoteJid = msg.key?.remoteJid;
      
      if (!msg.message || remoteJid === 'status@broadcast') continue;
      
      logDebug(`Processing message: type=${type}, JID=${remoteJid}, fromMe=${fromMe}`);
      
      // Save to DB and Emit to Socket
      // We process both notify and append, but prioritize notify for logs
      await handleMessageUpsert(instanceId, msg, type === 'notify');
    }
  });

  return sock;
}

// API Routes
app.post('/instance/create', async (req, res) => {
  const { id, name } = req.body;
  if (!id) return res.status(400).send('ID required');
  
  try {
    // Save initial instance to Supabase
    await syncInstanceStatus(id, 'DISCONNECTED', null, name);
    
    // Start connection
    connectToWhatsApp(id).catch(err => console.error(`[${id}] Connection error:`, err));
    
    res.json({ success: true, message: 'Instance created, wait for QR code via socket' });
  } catch (error) {
    console.error('Error creating instance:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/instances', async (req, res) => {
  const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('DB Timeout')), 5000));
  try {
    const { data, error } = await Promise.race([
      supabase.from('instances').select('*'),
      timeoutPromise
    ]);
    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error fetching instances:', error.message);
    const list = Array.from(instances.keys()).map(id => ({
      id,
      name: `WhatsApp ${id.slice(0, 4)}`,
      status: 'CONNECTED'
    }));
    res.json(list);
  }
});

app.post('/message/send', async (req, res) => {
  console.log('--- RECEIVED /message/send ---', req.body.number);
  const { id, number, message, media_url, media_type, buttons, flow_id } = req.body;
  if (!id || !number || (!message && !media_url && !buttons)) {
    console.error('Missing fields in /message/send:', req.body);
    return res.status(400).send('Missing fields');
  }

  try {
    const rawNumber = number.replace(/\D/g, '');
    let remoteJid = normalizeJid(number);
    logDebug(`[${id}] Request to send message to: ${remoteJid}`);
    
    // Logic to choose between Z-API (Pro) and Baileys (Local)
    const useZApi = process.env.ZAPI_ENABLED === 'true' && process.env.ZAPI_INSTANCE_ID && process.env.ZAPI_TOKEN;

    let result;

    if (useZApi) {
      logDebug(`[${id}] Sending via Z-API (Pro) to ${remoteJid}`);
      try {
        result = await sendZApiMessage(remoteJid, { 
          text: message, 
          buttons,
          mediaUrl: media_url 
        });
      } catch (zapiErr) {
        logDebug(`[${id}] Z-API error: ${zapiErr.message}`);
        // If Z-API fails, we fallback to Baileys ONLY if the socket exists
        const sock = instances.get(id);
        if (sock) {
             logDebug(`[${id}] Z-API failed, falling back to Baileys...`);
        } else {
             throw zapiErr;
        }
      }
    }

    // If result is still null, it means Z-API was disabled OR it failed and we have a socket
    if (!result) {
      const sock = instances.get(id);
      if (!sock) {
        console.error(`Instance ${id} not found`);
        return res.status(404).json({ error: 'Instância não encontrada ou desconectada. Conecte o WhatsApp ou verifique a Z-API.' });
      }

      // Verify JID with WhatsApp (only for Baileys)
      let resultOnWA;
      try {
        const results = await sock.onWhatsApp(remoteJid);
        if (results && results.length > 0 && results[0].exists) {
          resultOnWA = results[0];
        }
      } catch (e) {
        logDebug(`[${id}] onWhatsApp fail: ${e.message}`);
      }
      
      // Brazilian fallback
      if (rawNumber.startsWith('55') && (!resultOnWA || !resultOnWA.exists)) {
          logDebug(`[${id}] Trying Brazilian fallback for ${rawNumber}`);
          let altJid;
          if (rawNumber.length === 13) altJid = rawNumber.slice(0, 4) + rawNumber.slice(5) + '@s.whatsapp.net';
          else if (rawNumber.length === 12) altJid = rawNumber.slice(0, 4) + '9' + rawNumber.slice(4) + '@s.whatsapp.net';
          
          if (altJid) {
              try {
                  const results = await sock.onWhatsApp(altJid);
                  if (results && results.length > 0 && results[0].exists) resultOnWA = results[0];
              } catch (e) { logDebug(`[${id}] fallback fail: ${e.message}`); }
          }
      }

      if (!resultOnWA || !resultOnWA.exists) {
        logDebug(`[${id}] Number ${number} not found on WA`);
        return res.status(404).json({ success: false, error: 'O número informado não está no WhatsApp.' });
      }

      const finalJid = resultOnWA.jid;
      remoteJid = finalJid; // update for history save

      if (buttons && buttons.length > 0) {
        logDebug(`[${id}] Sending via Baileys (Local) - Interactive Message to ${finalJid}`);
        result = await sendInteractiveMessage(sock, finalJid, { 
          text: message, 
          buttons,
          mediaUrl: media_url 
        });
      } else if (media_url) {
        logDebug(`[${id}] Sending via Baileys (Local) - Media to ${finalJid}: ${media_url}`);
        const response = await axios.get(media_url, { responseType: 'arraybuffer', timeout: 45000 });
        const buffer = Buffer.from(response.data);
        
        if (media_type === 'image') result = await sock.sendMessage(finalJid, { image: buffer, caption: message });
        else if (media_type === 'audio') result = await sock.sendMessage(finalJid, { audio: buffer, ptt: true });
        else if (media_type === 'video') result = await sock.sendMessage(finalJid, { video: buffer, caption: message });
        else result = await sock.sendMessage(finalJid, { document: buffer, caption: message, fileName: 'arquivo' });
      } else {
        logDebug(`[${id}] Sending via Baileys (Local) - Text to ${finalJid}`);
        result = await sock.sendMessage(finalJid, { text: message });
      }
    }

    if (flow_id && buttons && buttons.length > 0) {
      await supabase.from('flow_sessions').upsert({
        contact_remote_id: remoteJid,
        flow_id: flow_id,
        current_step_id: 'mother',
        updated_at: new Date().toISOString()
      }, { onConflict: 'contact_remote_id' });
    }
    
    if (!result || !result.key) throw new Error('Falha interna: o WhatsApp não retornou confirmação de envio.');
    logDebug(`[${id}] Success: ${result.key.id}`);

    // Save to message history in background
    supabase.from('messages').insert({
        instance_id: id,
        remote_jid: remoteJid,
        body: message || '',
        from_me: true,
        timestamp: new Date().toISOString(),
        media_url: media_url,
        media_type: media_type
      }).then(({ error }) => {
        if (error) logDebug(`[${id}] Supabase save error: ${error.message}`);
      }).catch(e => logDebug(`[${id}] sync/save fail: ${e.message}`));
    
    res.json({ success: true, result });
  } catch (error) {
    logDebug(`[${id}] CRITICAL SEND ERROR: ${error.message} \nStack: ${error.stack}`);
    res.status(500).json({ error: error.message });
  }
});

const PORT = 3001;
app.delete('/instance/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const sock = instances.get(id);
    if (sock) {
      sock.logout().catch(() => {});
      instances.delete(id);
    }
    
    // Delete from Supabase
    await supabase.from('instances').delete().eq('id', id);
    
    // Clear session files
    const sessionPath = path.join(__dirname, '../../sessions', id);
    if (fs.existsSync(sessionPath)) {
      fs.rmSync(sessionPath, { recursive: true, force: true });
    }
    
    res.send({ message: 'Instance deleted' });
  } catch (error) {
    res.status(500).send({ error: error.message });
  }
});

server.listen(PORT, async () => {
  console.log(`WhatsApp Management Server running on port ${PORT}`);
  
  // Auto-reconnect sessions on startup
  const sessionsDir = path.join(__dirname, '../../sessions');
  if (fs.existsSync(sessionsDir)) {
    try {
      if (fs.lstatSync(sessionsDir).isDirectory()) {
        const folders = fs.readdirSync(sessionsDir);
        console.log(`Found ${folders.length} sessions to reconnect...`);
        for (const folder of folders) {
          const sessionPath = path.join(sessionsDir, folder);
          if (fs.lstatSync(sessionPath).isDirectory()) {
            console.log(`Reconnecting instance: ${folder}`);
            connectToWhatsApp(folder).catch(err => console.error(`Failed to reconnect ${folder}:`, err));
          }
        }
      }
    } catch (e) {
      console.error('Error scanning sessions directory:', e);
    }
  }
});

// Crash protection
process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION]', err);
    logDebug(`CRITICAL CRASH: ${err.message}\n${err.stack}`);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('[UNHANDLED REJECTION] at:', promise, 'reason:', reason);
    logDebug(`CRITICAL REJECTION: ${reason}`);
});
