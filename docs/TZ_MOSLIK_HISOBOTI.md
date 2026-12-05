# Algoritm amaliyot monitoringi — TZ ga moslik hisoboti

**Tekshirilgan:** `practise-main` (frontend), `practise-back` (backend), `Algoritm_Amaliyot_TZ.docx` (v1.0, 10.10.2026).
**Usul:** ikkala repozitoriyning har bir fayli o‘qildi; eski backend haqiqiy PostgreSQL’da ishga tushirilib, TZ bandlari so‘rovlar bilan sinab ko‘rildi; so‘ng tuzatildi va avtomatik testlar yozildi.

## 1. Qisqa javob: «100% mos tushadimi?»

**Yo‘q — tuzatishdan oldin mos emas edi.** Backend TZ ning katta qismini to‘g‘ri bajargan edi (rollar, taklif havolalari, soat/foiz/baho hisobi, holat o‘tishlari, CSV himoyasi), lekin muhim nuqsonlar bor edi, **frontend esa TZ ning faqat koordinator qismini qamragan** (mentor va amaliyotchi kabinetlari bo‘sh «placeholder» edi, shu sababli Q4 oqimini ekrandan bajarib bo‘lmasdi).

**Hozir:** quyidagi hamma narsa tuzatildi va tekshirildi (52 ta backend test + 7 ta interfeys testi o‘tdi). Faqat 5 ta band **sizning qaroringizni** talab qiladi (4-bo‘lim), va 360 px ekran **haqiqiy brauzerda ko‘rilmagan** (5-bo‘lim).

## 2. Topilgan nuqsonlar (dalil bilan) va tuzatishlar

Dalil turi: **[sinov]** — eski kodda ishga tushirib ko‘rildi; **[kod]** — kodni o‘qib aniqlandi.

| # | TZ bandi | Eski holat | Tuzatish |
|---|---|---|---|
| 1 | 2, 4: tasdiqlangan qayd o‘zgarmaydi, «tuzatish so‘rovi ochiladi, yangi versiya qayta tasdiqlanadi» | Tuzatish so‘rovi umuman **yo‘q edi**: `/worklogs/:id/correction` → 404 **[sinov]** | Yangi `WorkLogCorrection` modeli va 4 ta endpoint; tasdiqlanguncha eski soat hisoblanadi; tasdiqlansa soat qayta hisoblanadi; bitta qaydga bitta ochiq so‘rov |
| 2 | 2: «koordinator kiritgan» belgisi | Amaliyotchi yozgan qaydni koordinator mentor nomidan tasdiqlasa, `createdByCoordinator=false` qolardi; koordinator yaratgan qaydda `approvedById` bo‘sh edi **[sinov]** | `decisionOnBehalf`, `rejectedById/At` ustunlari; tasdiqlovchi doim yoziladi; UI da «Koordinator tasdiqladi» belgisi |
| 3 | 3, 4: natija havolasi | 256+ belgili havola bazada `VARCHAR(255)` ga sig‘may **500 xato** berardi (Joi 500 gacha ruxsat) **[sinov]** | `TEXT` ustun, Joi 2000 |
| 4 | 4: haftalik hisobot 4 bo‘limdan iborat | Faqat 5 belgili matn bilan ham qabul qilinardi **[sinov]** | Natijalar, ko‘nikmalar, qiyinchiliklar, keyingi reja — hammasi majburiy; baholanmaguncha amaliyotchi tuzata oladi |
| 5 | 3, 6: to‘xtatilgan davrda eslatma chiqmaydi (Q7) | To‘xtatish davri **saqlanmasdi**; davom ettirilgach, to‘xtatilgan haftalar uchun «hisobot kechikdi» eslatmalari orqaga qarab chiqardi **[kod]** | `pausePeriods` tarixi; jadval, hisobot va davomat qoidalari shu kunlarni hisoblamaydi (test bilan tasdiqlangan) |
| 6 | 6: ketma-ket 2 kun sababsiz kelmaslik | Faqat «oxirgi 2 rejalashtirilgan kun» tekshirilardi; mentor kechroq tasdiqlasa yoki oxirgi kunga qayd yo‘q bo‘lsa signal **berilmasdi** — bir xil ma’lumotda eski kod 0 ta, yangi kod signal berdi **[sinov]** | Oxirgi 60 kundagi har qanday ketma-ket juftlik; keyin tasdiqlangan «Keldi» qayd bo‘lsa signal yopiladi |
| 7 | 4: «hisobot muddati juma 18:00, koordinator sozlaydi» | Faqat `.env` da; ilovadan sozlab bo‘lmasdi **[kod]** | `Settings` jadvali, `GET/PUT /api/settings`, «Sozlamalar» ekrani; muddatlar soatiga tekshiriladi |
| 8 | 4: bayram/ta’til haftalari uchun istisno | Faqat butun hafta ish kuni bo‘lmaganda ishlardi **[kod]** | `exemptWeeks` + «Istisno haftalar» oynasi (sabab majburiy, audit) |
| 9 | 4: «qayd kutilmoqda» holati | API da yo‘q edi **[kod]** | `GET /placements/:id/tracking` (kunlar + haftalar + muddatlar), amaliyotchi bosh ekrani |
| 10 | 7: kirish urinishlariga limit | Muvaffaqiyatli kirishlar ham limitni «yerdi»; proksi (Render) ortida **hamma foydalanuvchi bitta IP** bo‘lib, global 10 ta urinish limiti bo‘lardi (`trust proxy` yo‘q) **[kod]** | `trust proxy`, faqat muvaffaqiyatsiz urinishlar sanaladi, taklif/tiklash tokenlari uchun alohida limit |
| 11 | 7: bir yozuvni ikki kishi tahrirlasa ziddiyat | Versiya majburiy emasdi (yuborilmasa tekshirilmasdi); Kompaniya, O‘quvchi, Muammo, Foydalanuvchida umuman versiya **yo‘q edi** — oxirgi yozuv jim ustiga yozardi **[sinov: Kompaniya; qolganlari — kod]** | Hamma tahrir/qaror endpointlarida `version` **majburiy** va hamma jadvalda mavjud; eski versiya → 409 |
| 12 | 7: takror yozuvlardan himoya | `A@x.uz` va `a@x.uz` ikki alohida o‘quvchi/akkaunt bo‘lardi **[sinov]** | Emaillar kichik harfga keltiriladi; `Students.email` unikal indeks; migratsiya eski ma’lumotni kichik harfga o‘tkazadi |
| 13 | 7: baza migratsiyalari | `sequelize.sync({alter:true})` har ishga tushishda — ishlab chiqarishda xavfli, migratsiya yo‘q **[kod]** | Raqamli migratsiyalar (`migrations/`), bo‘sh va eski bazada ham xavfsiz (ikkalasi sinalgan) |
| 14 | 7: zaxira/tiklash, konfiguratsiya namunasi, yo‘riqnoma | Yo‘q edi **[kod]** | `backup.sh`/`restore.sh` (tiklash sinovi o‘tkazildi), `.env.example`, README, rol qo‘llanmasi |
| 15 | 3: ishga olish sanalari | Qabul sanasi taklifdan oldin, kelajakdagi taklif/qabul sanasi qabul qilinardi **[kod]** | Sana tartibi va kelajak sana tekshiruvlari |
| 16 | 3: qayta ochish | O‘quvchida boshqa faol amaliyot bo‘lsa xom DB xatosi (umumiy 409) **[kod]** | Aniq xabar bilan oldindan tekshiruv; mentor/kompaniya faolligi ham tekshiriladi |
| 17 | 5: yakuniy baholash | Mezonlar majburiy emasdi; koordinator mentor nomidan kirita olmasdi (mentor yo‘q bo‘lsa yopib bo‘lmasdi); eski qiymat audit’ga yozilmasdi **[kod]** | 5 mezon majburiy (yoki «Baholanmadi»); koordinator — mentor nomi va sabab bilan; eski→yangi audit’da |
| 18 | 2: audit — «kim, qachon, nimani, nima sababli» | Mentor qarorlari, haftalik baho, yakuniy baho, muammo kartasi, sozlamalar audit’ga tushmasdi; «nimani» (eski→yangi) yo‘q edi **[kod]** | Hammasi yoziladi, `old`/`new` bilan |
| 19 | 2, 3: mas’ul tayinlash | Mentor muammo kartasiga **istalgan** foydalanuvchini mas’ul qila olardi — begona odam o‘quvchi muammosini ko‘rib qolardi **[kod]** | Mas’ul faqat shu amaliyotning mentori, amaliyotchisi yoki koordinator |
| 20 | 7: HTTPS/sessiya | Parol almashsa/akkaunt o‘chirilsa eski token amal qilardi (24 soat) | Akkaunt o‘chirilsa token darhol ishlamaydi; parol o‘zgarsa eski tokenlar va bir martalik havolalar bekor |
| 21 | 6: statistika paneli | Faqat 4 ta karta (6 ta kerak: «yakunlangan amaliyotlar», «faol hamkor kompaniyalar» ko‘rinmasdi) **[kod]** | 6 ta karta |
| 22 | 6: jadval va filtrlar | «Ishga olish holati» ustuni yo‘q; filtrlar: faqat qidiruv/holat/kompaniya (mentor, yo‘nalish, sana, ishga olish yo‘q); o‘quvchilar ro‘yxati 100 tada kesilardi (1000 o‘quvchida qolganlarini tanlab bo‘lmasdi) **[kod]** | Barcha ustun va filtrlar; qidiruvli o‘quvchi tanlash; 25/50 sahifalash; CSV xuddi shu filtrlar bilan |
| 23 | 6: kartochkalar, eslatmalar ekrani, muammo kartasi boshqaruvi, mentor almashtirish, faolsizlantirish | Interfeysda **yo‘q** (faqat yaratish/arxivlash) **[kod]** | Hammasi qo‘shildi |
| 24 | 6: mentor va amaliyotchi kabinetlari | **Yo‘q** (placeholder) **[kod]** | To‘liq yozildi (bosh ekran, qaydlar, hisobotlar, baholash, tuzatish so‘rovi, muammolar, eslatmalar) |
| 25 | 1: «o‘zbek lotin interfeysi», «ishlamaydigan tugmalar bo‘lmaydi» | Til tugmasi (UZ/EN) yarim ishlardi — ko‘p matn qotirilgan o‘zbekcha | Til tugmasi olib tashlandi; faqat o‘zbek lotin |
| 26 | UX / Q8: «saqlash xatosi muvaffaqiyat deb ko‘rsatilmaydi» | `prompt()/alert()` bilan; «Tizim faol» yozuvi qotirilgan (soxta ko‘rsatkich) | Yagona dialoglar; muvaffaqiyat faqat server javobidan keyin; xato dialog ichida |
| 27 | 1: sana Asia/Tashkent | Yuqori paneldagi sana brauzer vaqtidan | Sana serverdan (`/users/me`) |

## 3. TZ bandlari bo‘yicha yakuniy holat

✅ — mos (tuzatishdan oldin ham, keyin ham) · 🔧 — tuzatildi/qo‘shildi · ⚠️ — qaror kerak

| TZ | Talab | Holat |
|---|---|---|
| 1 | Uch rol; ochiq ro‘yxatdan o‘tish yo‘q; email/Telegram keyingi bosqich | ✅ |
| 1 | Faqat o‘zbek lotin interfeysi | 🔧 |
| 2 | Taklif havolasi: rol/biriktirish tokendan, 72 soat, bir martalik | ✅ |
| 2 | Parolni tiklash (tavsiya) | 🔧 koordinator bergan bir martalik havola |
| 2 | Faolsizlantirish, mentor almashtirish, yangi mentor faqat joriy tarixni ko‘radi, muallif saqlanadi | ✅ API · 🔧 ekran, token darhol bekor |
| 2 | Audit | 🔧 |
| 3 | Bir vaqtda bitta faol joylashtirish (bazada ham) | ✅ |
| 3 | Holatlar va o‘tishlar, sabab majburiy, qayta ochish | ✅ · 🔧 to‘xtatish tarixi, aniq xatolar |
| 3 | Reja soati jadvaldan; qo‘lda o‘zgartirish sababi; 3–5 natija | ✅ |
| 4 | Qayd validatsiyasi (sana, 0,5 qadam, kelmaganda 0, izoh, jadvaldan tashqari, http/https) | ✅ |
| 4 | Tuzatish so‘rovi; «qayd kutilmoqda»; 4 bo‘limli hisobot; sozlanadigan muddat; istisno haftalar | 🔧 |
| 4 | Hisoblash: faqat tasdiqlangan soat, foiz ≤100%, ortiqcha alohida, kalendar kun soatga qo‘shilmaydi | ✅ (Q3 testi) |
| 5 | Haftalik baho (5 mezon, «Baholanmadi», o‘rtacha, 1–2 ball sababi) | ✅ (Q5 testi) |
| 5 | Yakuniy baholash, ishga olish holatlari, «ish boshlagan» tasdiqlovchi bilan | ✅ · 🔧 yuqoridagi tuzatishlar |
| 6 | Koordinator/mentor/amaliyotchi ekranlari | 🔧 |
| 6 | Avtomatik qoidalar: 09:00 + muddat o‘tganda; takrorlanmaydi; yopiladi | ✅ · 🔧 soatlik muddat tekshiruvi, to‘xtatish, juftlik |
| 6 | CSV: filtrlangan, davr+vaqt, formula himoyasi, faqat koordinator | ✅ · 🔧 ekrandagi barcha filtrlar |
| 7 | Server tekshiruvlari, tashqi kalit, takror himoya, bcrypt, maxfiy log yo‘q | ✅ · 🔧 emailga unikal indeks |
| 7 | Kirish limiti, versiya tekshiruvi | 🔧 |
| 7 | Sessiya: brauzer xotirasi faqat interfeys sozlamalari uchun | ⚠️ (4-bo‘lim, №1) |
| 7 | Migratsiya, zaxira/tiklash, konfiguratsiya, yo‘riqnoma, rol qo‘llanma, qabul sinovlari, demo ajratish | 🔧 |
| 7 | 1 000 o‘quvchi / 100 kompaniya / 50 foydalanuvchi, 95% < 2 s | ✅ ro‘yxat API’lari (ACCEPTANCE_TESTS.md) |
| 7 | Q9: 360 px | 🔧 CSS qoidalari · ⚠️ brauzerda ko‘rilmagan |

## 4. Sizning qaroringizni talab qiladigan masalalar

1. **Token `localStorage` da.** TZ: «brauzer xotirasi faqat interfeys sozlamalari uchun». Eng to‘g‘ri yechim — `httpOnly` cookie. Lekin frontend va API **turli domen**da (`*.onrender.com`) bo‘lsa, Safari/iPhone uchinchi tomon cookie’sini bloklaydi va kirish buziladi. Shuning uchun men buni **o‘zgartirmadim**. TZ o‘zi «autentifikatsiya usuli kelishiladi» deydi — instruktor bilan kelishing. Variantlar: (a) hozirgidek; (b) bitta domen ostida (proksi) + cookie; (c) token faqat xotirada (sahifa yangilansa qayta kirish). Token boshqaruvi `src/api.js` da bitta joyda — almashtirish oson.
2. **«Taklif olganlar»** hozir: taklif berilgan, qabul qilingan yoki ish boshlagan o‘quvchilar. Taklifni **rad etgan yoki bekor qilingan** o‘quvchilar kirmaydi. TZ aniq aytmagan.
3. **Ketma-ket sababsiz kelmaslik signali** keyin tasdiqlangan «Keldi» qayd paydo bo‘lsa yopiladi («shart bartaraf bo‘ldi» ning mening talqinim).
4. **Amaliyotchi** o‘zining ishga olish holatini ko‘radi (ichki izohsiz); TZ amaliyotchi ruxsatlarida uni sanamagan.
5. **Email xabarlari** yo‘q (TZ: keyingi bosqich), shuning uchun taklif va parol tiklash havolalarini koordinator o‘zi yuboradi (Telegram/email).

## 5. Tekshirilmagan narsalar (halol ro‘yxat)

- **360 px ekran** haqiqiy brauzerda ko‘rilmadi (muhitda brauzer yo‘q). Mobil uchun CSS qoidalari yozildi (jadvallar gorizontal aylanadi, formalar bir ustunga o‘tadi), lekin ko‘z bilan tekshirilmagan.
- **Haqiqiy hosting (Render)**: faqat lokal PostgreSQL 16 da sinalgan. Eski bazangizda migratsiya 3 qatorli sinov bazasida sinaldi — **ishga tushirishdan oldin `pg_dump` oling**.
- **Render bepul tarifi** serverni «uxlatadi» (birinchi so‘rov ~30–50 s) va 09:00 cron o‘tib ketishi mumkin; ishga tushganda bir marta tekshiruv bor, lekin ishonchli ish uchun pullik tarif kerak.
- **Xavfsizlik auditi/penetratsion sinov** o‘tkazilmadi; faqat kod darajasidagi tekshiruvlar.
- **50 foydalanuvchi** sinovi sun’iy (bitta endpointga 50 parallel so‘rov), real foydalanish emas.
- Ko‘p nusxali (bir nechta server) ishlashda cron takrorlanishi bazadagi unikal indeks bilan himoyalangan, lekin sinalmagan.

## 6. Qo‘llash tartibi (ishlab chiqarishga o‘tkazishda)

1. **Zaxira oling** (`scripts/backup.sh`).
2. Backend: yangi fayllarni qo‘ying, `npm install` (yangi: `helmet`). Muhit o‘zgaruvchilari: `JWT_SECRET` (**kamida 16 belgi**, majburiy), `FRONTEND_URL` (frontend manzili — CORS va taklif havolalari uchun), `DATABASE_URL` o‘sha-o‘sha. Start buyrug‘i o‘zgarmadi: `node app.js`. Birinchi ishga tushishda migratsiya o‘zi bajariladi.
3. **Hamma foydalanuvchi qayta kiradi** (token formati o‘zgardi).
4. **API o‘zgarishi:** tahrirlash/qaror endpointlarida `version` majburiy; haftalik hisobot 4 maydon; `GET /users/me` javobiga `today` qo‘shildi.
5. Frontend: `VITE_API_URL` ni backend manziliga qo‘ying; statik hostingda `/* → /index.html` qayta yo‘naltirish (taklif havolasi `/register?token=…` uchun shart).
