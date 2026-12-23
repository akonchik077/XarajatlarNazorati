# Hisobchi — shaxsiy moliya

Daromad va xarajatlarni yozish, oylik natijalarni kuzatish va pul oqimini ko'rish uchun o'zbek tilidagi React ilovasi. Ilova Node.js va Express API bilan ishlaydi; hisoblar hamda yozuvlar SQLite bazasida saqlanadi.

## Ishga tushirish

1. Node.js **22.13 yoki undan yangi** versiyasini o'rnating. SQLite Node.js ichidagi `node:sqlite` modulidan foydalanadi.
2. Loyiha papkasida `npm install` buyrug'ini bajaring.
3. Birinchi terminalda `npm run server` buyrug'i bilan Express backendini ishga tushiring.
4. Ikkinchi terminalda `npm run dev` buyrug'ini bajaring va Vite ko'rsatgan manzilni oching. Vite Tailwind CSS'ni yig'adi va `/api` so'rovlarini Express'ga uzatadi.
5. Hisob yaratishda ismingiz, emailingiz va kamida 8 belgili parolingizni kiriting.

Standart sozlamalar alohida `.env` faylisiz ishlaydi. Port yoki baza joyini o'zgartirish kerak bo'lsa, `.env.example` faylidan `.env` nusxa oling va qiymatlarni tahrirlang. Muhim muhit sozlamalari:

- `PORT` — Express porti, standart qiymati `3001`.
- `DATABASE_PATH` — SQLite fayli, standart joyi `./data/xarajatlar.sqlite`.
- `NODE_ENV` — ishlab chiqarish muhitida `production` qilib, ilovani HTTPS orqali xizmat qiling; shu holatda sessiya cookie'siga `Secure` belgisi qo'yiladi.
- `WEB_ORIGINS` — rivojlantirish vaqtida ruxsat etilgan frontend manzillari.

## Ma'lumotlar va xavfsizlik

- Har bir foydalanuvchining tranzaksiyalari serverda foydalanuvchi sessiyasi orqali ajratiladi. API foydalanuvchi identifikatorini so'rov tanasidan olmaydi.
- Ro'yxatdan o'tishda kiritilgan ism foydalanuvchi profilida SQLite bazasida saqlanadi. Avvaldan mavjud hisoblar yo'qotilmaydi; yangi migratsiya ular uchun emaildan ism hosil qiladi.
- Parollar SQLite'ga ochiq yozilmaydi: Node.js `scrypt` bilan tasodifiy salt ishlatib xeshlanadi. Sessiya identifikatori `HttpOnly`, `SameSite=Lax` cookie'da saqlanadi va server bazasida xeshlangan ko'rinishda turadi.
- Tranzaksiya summasi, turi, kategoriya va sana serverda ham tekshiriladi. O'chirilgan yozuvni 10 soniya ichida qaytarish mumkin.
- Tranzaksiyalar faqat SQLite bazasida saqlanadi; ilova brauzer xotirasidan o'qimaydi va unga yozmaydi. Oldingi versiyadagi brauzer yozuvlari import qilinmaydi, lekin mavjud localStorage ma'lumotlari o'zgartirilmaydi.
- SQLite fayli `data/xarajatlar.sqlite`da yaratiladi va Git'dan `.gitignore` orqali chetlatilgan. Jadvallar server ishga tushganda `server/migrations/` ichidagi versiyalangan SQL migratsiyalar bilan yaratiladi.

## Tuzilishi va ma'lumotlar oqimi

- `src/App.jsx` — kirish/ro'yxatdan o'tish, foydalanuvchi nomi bilan Dashboard, forma, serverga tranzaksiya yuborish va oylik hisob-kitob.
- `src/styles.css` — Tailwind CSS `@theme` va `@apply` orqali interfeys stillari; moslashuvchan joylashuv, fokus holatlari va harakatni kamaytirish qo'llab-quvvatlanadi.
- `server/app.js` — Express API, cookie-sessiya tekshiruvi va foydalanuvchiga tegishli tranzaksiya amallari.
- `server/auth.js` — parolni xavfsiz xeshlash, sessiya tokenini yaratish va cookie yordamchilari.
- `server/database.js` va `server/migrations/` — SQLite ulanishi va sxema migratsiyalari.
- `server/validation.js` — email, parol, sana va tranzaksiya maydonlari tekshiruvi.
- `vite.config.js` — ishlab chiqishda frontend `/api` yo'llarini backendga uzatadi.
- `server/migrations/002_user_display_name.sql` — mavjud foydalanuvchilar va tranzaksiyalarni saqlagan holda ism ustunini qo'shadi.
- `server/migrations/003_remove_legacy_import.sql` — import uchun ortiqcha ustunni olib tashlaydi, tranzaksiya yozuvlarini saqlaydi.

## Tekshiruvlar

- `npm test` — autentifikatsiya, sessiya, foydalanuvchilararo ajratish, validatsiya, tranzaksiya amallari va migratsiya testlari.
- `npm run build` — frontend ishlab chiqarish yig'ilmasi.
