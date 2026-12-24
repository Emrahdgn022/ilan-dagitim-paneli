# WhatsApp İlan Paneli

Bu uygulama Meta WhatsApp Business Cloud API üzerinden açıkça izin vermiş bireysel alıcılara, yönetici onayıyla mesaj gönderir.

## Önemli kapsam
- WhatsApp Web QR ile kişisel hesap bağlama veya WhatsApp gruplarını listeleme/mesaj aktarma yoktur. Resmî Cloud API bunları sağlamaz.
- Yalnızca açıkça izinli bireysel alıcılar eklenebilir.
- WhatsApp'ın mesaj şablonu ve 24 saatlik müşteri hizmeti penceresi kuralları geçerlidir.
- Her kampanya gönderimi öncesi panelde ayrıca onay istenir.

## Kurulum
1. Node.js 20+ yükleyin.
2. `npm install`
3. `.env.example` dosyasını `.env` olarak kopyalayın.
4. Yönetici parolası hash'i üretin:
   `node -e "console.log(require('bcryptjs').hashSync('GÜÇLÜ_PAROLA', 12))"`
5. Meta Developer hesabında WhatsApp Cloud API kurup `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` değerlerini tanımlayın.
6. `SESSION_SECRET` için uzun ve rastgele bir değer belirleyin.
7. `npm start`

## Railway
- Deploy from GitHub repository.
- Start command: `npm start`
- Kalıcı veri için Railway Volume ekleyip `DB_PATH=/data/data.sqlite` tanımlayın ve volume'ü `/data` konumuna bağlayın.
- Tüm ortam değişkenlerini Railway Variables bölümüne girin.
