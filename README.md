# Algoritm amaliyot monitoringi — backend

Node.js 20+, Express 5, Sequelize 6, PostgreSQL 14+. Talablar: `Algoritm_Amaliyot_TZ.docx` (v1.0).
Hujjatlar: [`docs/TZ_MOSLIK_HISOBOTI.md`](docs/TZ_MOSLIK_HISOBOTI.md) · [`docs/ACCEPTANCE_TESTS.md`](docs/ACCEPTANCE_TESTS.md) · [`docs/ROLE_GUIDE.md`](docs/ROLE_GUIDE.md)

## Tezkor ishga tushirish

```bash
npm install
cp .env.example .env        # DB_* yoki DATABASE_URL, JWT_SECRET (≥16 belgi), FRONTEND_URL ni to‘ldiring
npm run seed:coordinator -- koordinator@algoritm.uz KuchliParol123   # birinchi koordinator (ochiq ro‘yxatdan o‘tish yo‘q)
npm start                   # migratsiyalar avtomatik bajariladi; Swagger: /api-docs
```

## Muhit o‘zgaruvchilari

| O‘zgaruvchi | Izoh |
|---|---|
| `DATABASE_URL` yoki `DB_HOST/DB_NAME/DB_USER/DB_PASSWORD` | PostgreSQL |
| `JWT_SECRET` | **Majburiy**, kamida 16 belgi (bo‘lmasa server ishga tushmaydi) |
| `FRONTEND_URL` | Frontend manzili (CORS va taklif havolalari). Vergul bilan bir nechta |
| `PORT`, `NODE_ENV` | |
| `RULES_ON_START` | `false` — ishga tushganda eslatma tekshiruvini o‘chiradi |
| `REPORT_DEADLINE_DAY/HOUR` | Hisobot muddatining **boshlang‘ich** qiymati (keyin koordinator ilovadan sozlaydi) |
| `DB_POOL_MAX` | Ulanishlar havzasi (standart 15) |
| `ENABLE_DOCS=false` | Swagger’ni o‘chirish |

## Migratsiyalar
`migrations/NNN_*.js` — server ishga tushganda va `npm run migrate` da bajariladi; bajarilganlari `schema_migrations` jadvalida. `001_baseline` bo‘sh bazada hamma narsani yaratadi, **eski (`sync alter`) bazani ma’lumotini yo‘qotmasdan yangilaydi** va qayta ishga tushirilsa zarar qilmaydi. Yangi o‘zgarish uchun yangi raqamli fayl qo‘shing — `sync({alter:true})` ishlatilmaydi.

## Zaxira va tiklash
```bash
./scripts/backup.sh ./backups                              # DATABASE_URL yoki DB_* bo‘yicha; fayl: amaliyot_YYYYMMDD_HHMM.dump
DATABASE_URL=<BO‘SH baza> ./scripts/restore.sh ./backups/amaliyot_….dump
```
Tavsiya: **kunlik** zaxira (cron yoki hosting funksiyasi), kamida **30 kun** saqlash; ishga tushirishdan oldin tiklash sinovi (sinab ko‘rilgan: `docs/ACCEPTANCE_TESTS.md`, Q8). Tiklashni **hech qachon** ishlayotgan bazaning ustiga qilmang.

## Hosting (Render) eslatmalari
- Proksi ortida ishlash uchun `trust proxy` yoqilgan (kirish limiti haqiqiy IP bo‘yicha).
- Bepul tarifda server uxlaydi (birinchi so‘rov 30–50 s) va 09:00 cron o‘tib ketishi mumkin; ishga tushganda bir marta tekshiruv bor. Ishonchli ish uchun pullik tarif.
- Start buyrug‘i: `node app.js`. Health: `GET /api/health`.

## Testlar
```bash
npm test                       # 52 ta (haqiqiy PostgreSQL; alohida sinov bazasi tavsiya etiladi)
npm run seed:demo              # faqat nomida demo/test bor bazaga yozadi (haqiqiy bazani himoyalaydi)
npm run loadtest               # yuk sinovi
```

## Xavfsizlik (qisqa)
Parollar bcrypt; JWT 24 soat, har so‘rovda akkaunt holati va parol “izi” tekshiriladi (faolsizlantirilgan/parol almashgan akkaunt tokeni darhol yaroqsiz); kirish urinishlari limiti (faqat muvaffaqiyatsizlari); barcha kirish Joi bilan tekshiriladi, kutilmagan maydonlar olib tashlanadi; ruxsatlar faqat serverda; maxfiy ma’lumotlar logga yozilmaydi; `helmet`; CORS faqat `FRONTEND_URL`.
**Ochiq masala:** token brauzerda `localStorage` da (TZ: «brauzer xotirasi faqat interfeys sozlamalari uchun») — `docs/TZ_MOSLIK_HISOBOTI.md` 4-bo‘lim №1.
