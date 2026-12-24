# WhatsApp İlan Dağıtım Paneli

Node.js tabanlı QR bağlantılı WhatsApp grup ilan aktarım paneli.

## Kurulum
- Node.js 20+ gereklidir.
- `.env.example` dosyasını `.env` olarak kopyalayın.
- `APP_USERNAME`, `APP_PASSWORD` ve en az 32 karakterlik benzersiz `SESSION_SECRET` tanımlayın.
- `npm install` ardından `npm start` çalıştırın.
- `http://localhost:3000` adresini açıp giriş yapın.
- Panelde QR bağlantısını başlatın; panel için ayırdığınız ayrı numarayla WhatsApp > Bağlı cihazlar > Cihaz bağla adımını uygulayın.

## Mevcut işlevler
- bcrypt parola saklama ve SQLite web oturumu.
- QR ile Baileys oturumu ve kimlik bilgilerinin dosyada saklanması.
- WhatsApp gruplarını listeleme; kaynak/hedef grup seçimi.
- Kaynak grupların erişilebilen mesaj geçmişini önizleme.
- Metin ve desteklenen görsel/video/dosya/ses mesajlarını onay sonrası hedef gruba gönderme.
- Aynı içerik+hedef ikilisi için tekrar gönderimi engelleme.
- SQLite işlem ve hata kayıtları.

## Yayınlama ve ücretsiz barındırma
GitHub deposunu bir Node/Docker barındırma servisine bağlayın. Ortam değişkenleri: `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET`, `DATA_DIR=/app/data`, `AUTH_DIR=/app/data/auth_info`. Uygulama sağlayıcının `PORT` değişkenini dinler; sağlık kontrolü `/health` yoludur.

Önemli: ücretsiz web servislerinin çoğu kalıcı disk sunmaz veya uykuya geçer. Bu durumda WhatsApp QR oturumu ve SQLite kayıtları yeniden başlatma/deploy sonrası kaybolabilir. Hem ücretsiz hem de yeniden başlatmada kalıcı oturum şartını birlikte garanti edemiyorum. Kalıcı diskli bir servis/plan gerekir. Bu repo için canlı dağıtım henüz yapılmadı; bir barındırma hesabı ve dağıtım yetkisi olmadan canlı URL üretilemez.

## Önemli sınırlamalar
- Baileys, WhatsApp'ın resmî Cloud API'si değildir; WhatsApp Web protokolüyle çalışır. WhatsApp koşulları, oturum kopması ve numara kısıtlaması riski vardır. Ayrı numara kullanın.
- WhatsApp geçmiş senkronizasyonu cihaz/hesap durumuna göre sınırlı olabilir. Grup listesinin gelmesi, geçmişteki tüm mesajların okunabileceği anlamına gelmez.
- Medya aktarımı mesajın sunucuda mevcut olmasına ve Baileys'in indirebilmesine bağlıdır. Her medya türü, alıntı, tepki veya etkileşimli mesaj birebir kopyalanmayabilir.
- Yinelenen kontrolü içerik özeti ve hedef grup üzerinden yapılır; anlamsal olarak aynı ilanı farklı metinle tanımaz.
- Gönderimler kullanıcı onayıyla yapılır. Gerçek WhatsApp hesabında canlı test edilmedi.
- Bu sürümün bağımlılık kurulumu, QR bağlantısı, geçmiş çekme, medya indirme ve hedef gönderimi bu ortamda çalıştırılarak doğrulanmadı. Test edilmemiş özellikler doğrulanmış olarak sunulmamaktadır.

## Gizlilik
WhatsApp kimlik bilgileri `AUTH_DIR` altında tutulur; bu klasörü ve `DATA_DIR` içeriğini herkese açık depoya koymayın. `.gitignore` bu verileri dışarıda tutar. Güçlü parola ve rastgele `SESSION_SECRET` kullanın.
