# WhatsApp İlan Dağıtım Paneli

## Özellikler
- Yönetici oturumu
- QR kodla WhatsApp Web cihaz bağlantısı (resmî olmayan Baileys entegrasyonu)
- Bağlı hesabın katıldığı grupları listeleme
- Grupları tek tek dağıtım için onaylama
- Bağlantı açıkken gelen metin grup mesajlarını kaydetme
- Seçilen mesajı yalnızca önceden onaylanmış gruplara, kullanıcı onayıyla aktarma
- Tekrar gönderilen mesajların ve işlem sonuçlarının kaydı

## Önemli uyarılar
Bu QR bağlantısı WhatsApp'ın resmî Business Platform API'si değildir. WhatsApp kullanım koşullarıyla uyumsuz olabilir ve hesabın geçici veya kalıcı olarak kısıtlanmasına yol açabilir. Hesap güvenliği veya kesintisiz çalışma garantisi yoktur.
Uygulama eski sohbet geçmişinin tamamını indiremez; bağlantı kurulduktan sonra aldığı metin grup mesajlarını kaydeder. Bu ilk sürümde fotoğraf/video/dosya aktarımı yoktur.
Yalnızca grup yöneticisinin/üyelerinin ilan paylaşımına izin verdiği grupları onaylayın. Her aktarım öncesinde panel ayrıca onay ister.

## Yerel kurulum
1. Node.js 20 veya üzeri.
2. `npm install`
3. `.env.example` dosyasını `.env` olarak kopyalayın.
4. Yönetici parolası hash'i üretin:
   `node -e "console.log(require('bcryptjs').hashSync('GÜÇLÜ_PAROLA', 12))"`
5. `SESSION_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` değerlerini ayarlayın.
6. `npm start`

## Railway dağıtımı
1. Railway'de **New Project → Deploy from GitHub Repo** seçin ve bu depoyu bağlayın.
2. Servise bir Volume ekleyip `/data` yoluna mount edin.
3. Variables bölümünde `SESSION_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `DB_PATH=/data/data.sqlite`, `WA_AUTH_DIR=/data/wa-auth` ayarlayın.
4. Deploy tamamlanınca uygulama domain'i oluşturun.
5. Paneli açın, giriş yapın, **QR kodu oluştur** deyin ve WhatsApp → Bağlı cihazlar → Cihaz bağla adımlarıyla QR'ı okutun.

Volume olmadan WhatsApp oturum dosyaları ve veritabanı deploy/restart sonrası kaybolabilir.
