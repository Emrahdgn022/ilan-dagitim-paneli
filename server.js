require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const wa = require("./wa");

const required = ["SESSION_SECRET", "ADMIN_USERNAME", "ADMIN_PASSWORD_HASH", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_VERIFY_TOKEN"];
const missing = required.filter(k => !process.env[k]);
if (missing.some(k => ["SESSION_SECRET","ADMIN_USERNAME","ADMIN_PASSWORD_HASH"].includes(k))) throw new Error("Güvenlik için SESSION_SECRET, ADMIN_USERNAME ve ADMIN_PASSWORD_HASH zorunludur.");

const app = express();
const db = new Database(process.env.DB_PATH || path.join(__dirname, "data.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS recipients (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
 opted_in INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS campaigns (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, recipient TEXT, campaign_id INTEGER,
 status TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

app.set("trust proxy", 1); // Railway arkasında güvenli oturum çerezleri
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
 secret: process.env.SESSION_SECRET,
 resave: false, saveUninitialized: false,
 store: new SQLiteStore({ db: "sessions.sqlite", dir: path.dirname(process.env.DB_PATH || path.join(__dirname, "data.sqlite")) }),
 cookie: { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use("/api/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }));
const auth = (req,res,next) => req.session.user ? next() : res.status(401).json({ error: "Oturum açmanız gerekiyor." });

app.post("/api/login", async (req,res) => {
 const { username, password } = req.body || {};
 const ok = username === process.env.ADMIN_USERNAME &&
   process.env.ADMIN_PASSWORD_HASH &&
   await bcrypt.compare(String(password || ""), process.env.ADMIN_PASSWORD_HASH);
 if (!ok) return res.status(401).json({ error: "Kullanıcı adı veya şifre hatalı." });
 req.session.user = username;
 res.json({ ok: true });
});
app.post("/api/logout", auth, (req,res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", auth, (req,res) => res.json({ username: req.session.user }));

app.get("/api/recipients", auth, (req,res) => res.json(db.prepare("SELECT * FROM recipients ORDER BY id DESC").all()));
app.post("/api/recipients", auth, (req,res) => {
 const name = String(req.body.name || "").trim();
 const phone = String(req.body.phone || "").replace(/[^+0-9]/g, "");
 const opted = req.body.opted_in === true;
 if (!name || !/^\+?[1-9]\d{7,14}$/.test(phone)) return res.status(400).json({error:"İsim ve uluslararası formatta geçerli telefon gerekli."});
 if (!opted) return res.status(400).json({error:"Yalnızca açıkça izin vermiş alıcılar eklenebilir."});
 try {
  const info = db.prepare("INSERT INTO recipients(name,phone,opted_in) VALUES(?,?,1)").run(name,phone);
  res.status(201).json(db.prepare("SELECT * FROM recipients WHERE id=?").get(info.lastInsertRowid));
 } catch { res.status(409).json({error:"Bu telefon zaten kayıtlı."}); }
});
app.delete("/api/recipients/:id", auth, (req,res) => {
 db.prepare("DELETE FROM recipients WHERE id=?").run(Number(req.params.id)); res.json({ok:true});
});

app.get("/api/campaigns", auth, (req,res) => res.json(db.prepare("SELECT * FROM campaigns ORDER BY id DESC").all()));
app.post("/api/campaigns", auth, (req,res) => {
 const title = String(req.body.title || "").trim(), body = String(req.body.body || "").trim();
 if (!title || !body || body.length > 4000) return res.status(400).json({error:"Başlık ve 4000 karakteri aşmayan mesaj gerekli."});
 const info = db.prepare("INSERT INTO campaigns(title,body) VALUES(?,?)").run(title,body);
 res.status(201).json(db.prepare("SELECT * FROM campaigns WHERE id=?").get(info.lastInsertRowid));
});
app.get("/api/logs", auth, (req,res) => res.json(db.prepare("SELECT logs.*, campaigns.title AS campaign_title FROM logs LEFT JOIN campaigns ON campaigns.id=logs.campaign_id ORDER BY logs.id DESC LIMIT 200").all()));

app.post("/api/campaigns/:id/send", auth, async (req,res) => {
 if (req.body.confirm !== true) return res.status(400).json({error:"Gönderim için açık onay gerekli."});
 const campaign = db.prepare("SELECT * FROM campaigns WHERE id=?").get(Number(req.params.id));
 if (!campaign) return res.status(404).json({error:"Kampanya bulunamadı."});
 const recipients = db.prepare("SELECT * FROM recipients WHERE opted_in=1").all();
 if (!recipients.length) return res.status(400).json({error:"Açık izinli alıcı bulunamadı."});
 if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) return res.status(503).json({error:"WhatsApp Cloud API ayarları yapılmamış."});
 let sent=0, failed=0;
 for (const r of recipients) {
  const already = db.prepare("SELECT id FROM logs WHERE campaign_id=? AND recipient=? AND status='sent'").get(campaign.id,r.phone);
  if (already) continue;
  try {
   const response = await fetch("https://graph.facebook.com/"+(process.env.WHATSAPP_API_VERSION || "v23.0")+"/"+process.env.WHATSAPP_PHONE_NUMBER_ID+"/messages", {
    method:"POST", headers:{Authorization:"Bearer "+process.env.WHATSAPP_TOKEN,"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:r.phone,type:"text",text:{preview_url:false,body:campaign.body}})
   });
   const data = await response.json();
   if (!response.ok) throw new Error(data.error?.message || "WhatsApp API hatası");
   sent++; db.prepare("INSERT INTO logs(recipient,campaign_id,status,detail) VALUES(?,?,?,?)").run(r.phone,campaign.id,"sent","Mesaj API tarafından kabul edildi.");
  } catch(e) {
   failed++; db.prepare("INSERT INTO logs(recipient,campaign_id,status,detail) VALUES(?,?,?,?)").run(r.phone,campaign.id,"failed",String(e.message).slice(0,500));
  }
 }
 db.prepare("UPDATE campaigns SET status=? WHERE id=?").run(failed ? (sent ? "partial" : "failed") : "sent",campaign.id);
 res.json({sent,failed,skipped:recipients.length-sent-failed,total:recipients.length});
});

app.get("/api/wa/status", auth, (req,res) => res.json(wa.status()));
app.post("/api/wa/connect", auth, async (req,res) => { try { await wa.start(); res.json(wa.status()); } catch(e) { res.status(500).json({error:e.message}); } });
app.post("/api/wa/disconnect", auth, async (req,res) => { try { await wa.disconnect(); res.json(wa.status()); } catch(e) { res.status(500).json({error:e.message}); } });
app.get("/api/wa/groups", auth, async (req,res) => { try { res.json(await wa.refreshGroups()); } catch(e) { res.status(400).json({error:e.message}); } });
app.patch("/api/wa/groups/:jid", auth, (req,res) => {
 const approved=req.body.approved===true?1:0;
 const info=wa.db.prepare("UPDATE wa_groups SET approved=? WHERE jid=?").run(approved,req.params.jid);
 if(!info.changes) return res.status(404).json({error:"Grup bulunamadı."});
 res.json({ok:true,approved:!!approved});
});
app.get("/api/wa/messages", auth, (req,res) => { const jid=String(req.query.group_jid||""); const rows=jid ? wa.db.prepare("SELECT * FROM wa_messages WHERE group_jid=? ORDER BY id DESC LIMIT 100").all(jid) : wa.db.prepare("SELECT * FROM wa_messages ORDER BY id DESC LIMIT 100").all(); res.json(rows); });
app.post("/api/wa/relay", auth, async (req,res) => {
 if(req.body.confirm!==true) return res.status(400).json({error:"Gönderim onayı gerekli."});
 const m=wa.db.prepare("SELECT * FROM wa_messages WHERE id=?").get(Number(req.body.message_id));
 if(!m) return res.status(404).json({error:"Kaynak mesaj bulunamadı."});
 try {
  const results=await wa.sendToGroups(m.body,req.body.group_jids,m.id);
  for(const r of results) db.prepare("INSERT INTO logs(recipient,campaign_id,status,detail) VALUES(?,?,?,?)").run(r.jid,null,r.ok?"sent":"failed",r.ok?"Grup mesajı gönderildi.":r.error);
  res.json({results});
 } catch(e) { res.status(400).json({error:e.message}); }
});
app.get("/webhook", (req,res) => {
 const mode=req.query["hub.mode"], token=req.query["hub.verify_token"], challenge=req.query["hub.challenge"];
 if(mode==="subscribe" && token===process.env.WHATSAPP_VERIFY_TOKEN) return res.status(200).send(challenge);
 res.sendStatus(403);
});
app.post("/webhook", (req,res) => { res.sendStatus(200); });
app.use(express.static(path.join(__dirname,"public")));
app.get("/health", (req,res) => res.status(200).json({ok:true,service:"whatsapp-ilan-paneli",time:new Date().toISOString()}));
app.get("*", (req,res) => res.sendFile(path.join(__dirname,"public","index.html")));
const port=process.env.PORT || 3000;
app.listen(port,()=>{
 console.log("Panel port "+port);
 // Persistent Railway volume varsa kayıtlı WhatsApp oturumunu otomatik geri yükle.
 // İlk kurulumda QR üretir; kullanıcı panelden QR durumunu görüntüleyebilir.
 wa.start().catch(err=>console.error("WhatsApp otomatik bağlantı başlatılamadı:",err.message));
});
