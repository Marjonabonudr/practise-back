# Qabul sinovlari natijasi (TZ 7-bo‘lim, Q1–Q9)

Sinovlar **haqiqiy PostgreSQL 16** va haqiqiy HTTP so‘rovlari bilan o‘tkazildi (soxta/mock yo‘q).
Backend: `npm test` → **52/52 o‘tdi** (yangi, bo‘sh bazada ham, migratsiya bilan). Interfeys: `npx vitest run` → **7/7 o‘tdi** (jsdom, haqiqiy backendga ulangan).

## Q1–Q9

| Q | Ssenariy | Qanday tekshirildi | Natija |
|---|---|---|---|
| Q1 | Koordinator kompaniya/mentor/o‘quvchi yaratadi, amaliyot biriktiradi; boshqa qurilmada ko‘rinadi | Testlar barcha yozuvlarni API orqali yaratib, **boshqa token/sessiya** bilan o‘qiydi; ma’lumot serverdagi bazada (brauzer xotirasida emas) | ✅ |
| Q2 | O‘quvchi boshqa o‘quvchi ID sini ochsa ma’lumot yo‘q; mentor biriktirilmagan o‘quvchiga kira olmaydi | `acceptance.test.js › Q2` (404 qaytadi; qaydlar, hisobotlar, kuzatuv, muammolar ham cheklangan; mentorga ichki izoh ko‘rinmaydi) | ✅ |
| Q3 | 160 soat reja, 40 tasdiqlangan, 8 tasdiqlanmagan → 25% | `Q3` testi: 160/40/yuborilgan 8 → `completionPercent=25`, qolgan 120; foiz 100% dan oshmaydi, ortiqcha alohida | ✅ |
| Q4 | Qaytarilgan qayd tuzatiladi, qayta yuboriladi, tasdiqlanadi; dublikat yo‘q | Backend `Q4` + **interfeys testi** (amaliyotchi → mentor qaytaradi → amaliyotchi tuzatadi → mentor tasdiqlaydi → bazada 4 soat). Dublikat → 409. Tasdiqlangan qayd uchun tuzatish so‘rovi oqimi ham sinalgan | ✅ |
| Q5 | 5, 4, 3 va 2 «Baholanmadi» → 4,0; hammasi bo‘sh → baho yo‘q | Backend `Q5` + interfeys testi (ekranda «o‘rtacha 4,0», 3 mezon) | ✅ |
| Q6 | Tugash sanasi o‘tishi avtomatik yakunlamaydi; taklif qabul «ish boshlagan»ni oshirmaydi | `rules.test.js` (muddati 3 kun o‘tgan amaliyot «Davom etmoqda» qoladi, `overdueDays=3`, eslatma chiqadi); `Q6` testi (offered/accepted → `startedWork` o‘zgarmaydi, started + koordinator tasdig‘i → +1) | ✅ |
| Q7 | To‘xtatilgan davrda davomat/hisobot eslatmasi chiqmaydi; bir voqeaga ikki eslatma yo‘q | To‘xtatilgan 2–3-haftalar uchun eslatma **yaratilmaydi**; `runAll()` 3 marta → nusxa soni o‘zgarmaydi; shart bartaraf bo‘lsa yopiladi | ✅ |
| Q8 | CSV filtrlangan; saqlash xatosi muvaffaqiyat deb ko‘rsatilmaydi; zaxiradan tiklanadi | CSV: BOM, filtr davri, yaratilgan vaqt, formula himoyasi (`'=HYPERLINK…`). UI: muvaffaqiyat xabari faqat server javobidan keyin; xato dialog ichida. **Zaxira**: 1005 o‘quvchi / 1005 amaliyot / 7040 qayd / 1408 hisobot / 106 foydalanuvchi `pg_dump` → bo‘sh bazaga `pg_restore` → sonlar **bir xil** | ✅ |
| Q9 | 360 px ekranda asosiy amallar; jadvallar aylanadi | CSS: 760 px va 400 px chegaralari, jadvallar `table-scroll` ichida, forma bir ustunli | ⚠️ **brauzerda ko‘rilmadi** (muhitda brauzer yo‘q) |

## Yuk sinovi (TZ 7: 1 000 o‘quvchi, 100 kompaniya, bir vaqtda 50 foydalanuvchi, 95% < 2 s)

Demo baza: 100 kompaniya, 100 mentor, 1 005 o‘quvchi, 1 005 amaliyot, 7 040 qayd, 1 408 hisobot (`scripts/seedDemo.js`).
Usul: har bir manzilga **50 parallel so‘rov × 6 raund** (eng og‘ir holat: hamma bir vaqtda bitta manzilga). Bitta jarayon, lokal baza.

| Manzil | p50 | p95 | Xato |
|---|---|---|---|
| `/dashboard/stats` | 207 ms | 372 ms | 0 |
| `/dashboard/table?limit=50` | 736 ms | 1110 ms | 0 |
| `/dashboard/table?limit=25&status=ongoing` | 479 ms | 607 ms | 0 |
| `/students?limit=50` | 254 ms | 348 ms | 0 |
| `/companies?limit=100` | 154 ms | 269 ms | 0 |
| `/placements?limit=50` | 484 ms | 978 ms | 0 |
| `/notifications` | 117 ms | 167 ms | 0 |
| `/action-items?limit=50` | 117 ms | 169 ms | 0 |
| `/dashboard/export` (1 000 qator CSV) | 4618 ms | 5819 ms | 0 |

- **Oddiy ro‘yxat API’lari: barcha so‘rovlar 2 soniyadan tez** (eng sekin p95 = 1,1 s) → maqsad bajarildi.
- CSV eksport — og‘ir va kam uchraydigan amal: **bitta** eksport ~0,09 s; 50 ta **bir vaqtdagi** eksportda 5,8 s (bu «oddiy ro‘yxat» emas).
- Sinov sun’iy; real hosting (Render) tarmoq kechikishi va sekinroq CPU ni o‘z ichiga olmaydi.

## Qayta ishga tushirish

```bash
# Backend (PostgreSQL kerak; .env dagi DB_* bo‘yicha). Testlar o‘z ma’lumotini yaratadi (bazani tozalamaydi) — alohida sinov bazasidan foydalaning.
cd amaliyot-back && npm install && npm test

# Interfeys + haqiqiy backend: avval backend va koordinatorni tayyorlang
node scripts/seedCoordinator.js e2e@test.uz Parol12345
PORT=3300 npm start &
cd ../amaliyot-front && npm install
VITE_API_URL=http://localhost:3300/api E2E_COORD_EMAIL=e2e@test.uz E2E_COORD_PASSWORD=Parol12345 npx vitest run

# Yuk sinovi (demo bazada!)
DB_NAME=amaliyot_demo npm run seed:demo -- 1000 100
BASE=http://localhost:3000/api EMAIL=... PASSWORD=... npm run loadtest -- 50 6
```
