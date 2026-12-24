const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
const baileys = require("@whiskeysockets/baileys");
const makeWASocket = baileys.default || baileys.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys;

let sock = null, qrData = null, state = "disconnected", phone = null, lastError = null;
const db = require("better-sqlite3")(process.env.DB_PATH || path.join(__dirname,"data.sqlite"));
db.exec(`
CREATE TABLE IF NOT EXISTS wa_groups (jid TEXT PRIMARY KEY, name TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS wa_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, group_jid TEXT NOT NULL, group_name TEXT, sender TEXT, body TEXT NOT NULL, message_key TEXT UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS wa_relays (message_id INTEGER NOT NULL, jid TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(message_id,jid));
`);
const authDir = process.env.WA_AUTH_DIR || path.join(__dirname,"wa-auth");
const textOf = m => m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || "";

async function start() {
 if (sock) return;
 state = "connecting"; lastError = null;
 const { state: auth, saveCreds } = await useMultiFileAuthState(authDir);
 let version;
 try { ({ version } = await fetchLatestBaileysVersion()); } catch {}
 sock = makeWASocket({ auth, version, printQRInTerminal: false, browser: ["Ilan Panel","Chrome","1.0.0"], syncFullHistory: false });
 sock.ev.on("creds.update", saveCreds);
 sock.ev.on("connection.update", async update => {
  if (update.qr) { qrData = await QRCode.toDataURL(update.qr); state = "qr"; }
  if (update.connection === "open") {
   qrData = null; state = "connected";
   phone = sock.user?.id?.split(":")[0] || null;
   try { const groups = await sock.groupFetchAllParticipating(); for (const [jid,g] of Object.entries(groups)) db.prepare("INSERT INTO wa_groups(jid,name,approved) VALUES(?,?,0) ON CONFLICT(jid) DO UPDATE SET name=excluded.name").run(jid,g.subject || jid); } catch(e) { lastError=e.message; }
  }
  if (update.connection === "close") {
   const code = update.lastDisconnect?.error?.output?.statusCode;
   sock = null; qrData = null; state = "disconnected";
   if (code !== DisconnectReason.loggedOut) setTimeout(() => start().catch(e => {lastError=e.message;state="error"}), 3000);
   else { lastError = "WhatsApp oturumu kapatıldı. Yeniden QR okutun."; }
  }
 });
 sock.ev.on("messages.upsert", ({ messages }) => {
  for (const m of messages || []) {
   const jid = m.key?.remoteJid;
   if (!jid || !jid.endsWith("@g.us") || m.key?.fromMe) continue;
   const body = textOf(m.message);
   if (!body) continue;
   const group = db.prepare("SELECT name,approved FROM wa_groups WHERE jid=?").get(jid);
   // Kaynak mesajları tüm gruplardan kaydet; onay yalnızca hedef gruplara gönderimde aranır.
   try { db.prepare("INSERT OR IGNORE INTO wa_messages(group_jid,group_name,sender,body,message_key) VALUES(?,?,?,?,?)").run(jid,group?.name || jid,m.key.participant || "",body,m.key.id || null); } catch {}
  }
 });
}
async function refreshGroups() {
 if (!sock || state !== "connected") throw new Error("WhatsApp bağlı değil.");
 const groups = await sock.groupFetchAllParticipating();
 const upsert = db.prepare("INSERT INTO wa_groups(jid,name,approved) VALUES(?,?,0) ON CONFLICT(jid) DO UPDATE SET name=excluded.name");
 const tx=db.transaction(items=>{for(const [jid,g] of Object.entries(items)) upsert.run(jid,g.subject || jid)});
 tx(groups);
 return db.prepare("SELECT * FROM wa_groups ORDER BY name").all();
}
function status(){return {state,phone,qr:qrData,error:lastError};}
async function sendToGroups(message, jids, sourceMessageId) {
 if (!sock || state !== "connected") throw new Error("WhatsApp bağlı değil.");
 if (!Array.isArray(jids) || !jids.length) throw new Error("Hedef grup seçilmedi.");
 const allowed=db.prepare("SELECT jid FROM wa_groups WHERE approved=1").all().map(x=>x.jid);
 const invalid=jids.filter(j=>!allowed.includes(j));
 if (invalid.length) throw new Error("Onaylanmamış gruplara gönderim engellendi.");
 const results=[];
 for (const jid of jids) {
  if (sourceMessageId != null) {
   try { db.prepare("INSERT INTO wa_relays(message_id,jid,status) VALUES(?,?,'sending')").run(sourceMessageId,jid); }
   catch { results.push({jid,ok:false,duplicate:true,error:"Bu mesaj bu gruba daha önce gönderildi veya önceki gönderimin sonucu belirsiz."}); continue; }
  }
  try {
   await sock.sendMessage(jid,{text:message});
   if (sourceMessageId != null) db.prepare("UPDATE wa_relays SET status='sent' WHERE message_id=? AND jid=?").run(sourceMessageId,jid);
   results.push({jid,ok:true});
  } catch(e) {
   if (sourceMessageId != null) db.prepare("UPDATE wa_relays SET status='failed' WHERE message_id=? AND jid=?").run(sourceMessageId,jid);
   results.push({jid,ok:false,error:e.message});
  }
 }
 return results;
}
async function disconnect(){ if(sock){const s=sock;sock=null;try{await s.logout()}catch{} } state="disconnected";qrData=null;phone=null; }
module.exports={start,status,refreshGroups,sendToGroups,disconnect,db};
