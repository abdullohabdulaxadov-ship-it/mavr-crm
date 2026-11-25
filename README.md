# Mavriyat.uz — Admin Panel (CRM)

Onlayn maktab boshqaruv paneli: ustozlar, o'quvchilar, davomat, maosh (KPI),
dars jadvali, to'lovlar, sotuv bo'limi (lidlar kanbani), marketing va HR.

Bu panel **Myhomework CRM** ning to'liq nusxasi asosida qurilgan: funksional
qismi bir xil, brend **Mavriyat.uz** ga, dizayn esa **oq · ko'k · qora**
tizimiga o'tkazilgan.

## Ishga tushirish

```bash
npm install
cp .env.example .env
npm run dev
```

Brauzer: [http://localhost:3000/login.html](http://localhost:3000/login.html)

**Standart login:** `admin` / `admin123` (productionda albatta o'zgartiring —
`ADMIN_INIT_PASSWORD` orqali ham qayta o'rnatish mumkin)

PostgreSQL majburiy — `.env` dagi `DATABASE_URL` ni to'ldiring, aks holda
server ishga tushmaydi. Jadvallar va boshlang'ich ma'lumotlar birinchi ishga
tushishda avtomatik yaratiladi (`server/db.js` → `initSchema`).

### Lokal baza (dev)

Loyihaning o'ziga tegishli PostgreSQL klasteri `.pgdata/` papkasida,
**5433-portda** ishlaydi — kompyuterdagi asosiy PostgreSQL (5432) ga
tegilmaydi. Boshqarish:

```bash
"C:\Program Files\PostgreSQL\17\bin\pg_ctl" -D "D:\mavr-school\.pgdata" -o "-p 5433" -l "D:\mavr-school\.pgdata\server.log" start
```

```bash
"C:\Program Files\PostgreSQL\17\bin\pg_ctl" -D "D:\mavr-school\.pgdata" stop
```

Bu klaster faqat lokal (`127.0.0.1`) ulanishlarni qabul qiladi va parolsiz
(`trust`) ishlaydi — **faqat ishlab chiqish uchun**. O'zingizning asosiy
bazangizga o'tmoqchi bo'lsangiz, `.env` dagi `DATABASE_URL` ni almashtiring;
`.pgdata/` papkasini bemalol o'chirib yuborsangiz ham bo'ladi.

### Internetga ochish (Cloudflare tunnel)

Noutbukning o'zi server bo'lib qoladi, tashqi havola Cloudflare orqali beriladi:

```bash
npm run share
```

Yoki `.run/` papkasidagi tayyor skriptlar (ikki marta bosib ishga tushiriladi,
Claude Code yopilsa ham ishlashda davom etadi):

| Skript | Vazifasi |
|---|---|
| **`.run/hammasini-boshlash.vbs`** | **Hammasi birdan — oynasiz** (baza + CRM + landing + 2 tunnel) |
| **`.run/hammasini-toxtatish.cmd`** | Hammasini to'xtatish |
| `.run/oynalarni-yashirish.cmd` | Ochiq qolgan terminal oynalarini yashiradi (jarayonlar ishlayveradi) |
| `.run/start-db.cmd` | Faqat PostgreSQL (5433) |
| `.run/start-server.cmd` | Faqat CRM serveri (3000) → jurnal: `.run/server.log` |
| `.run/start-tunnel.cmd` | Faqat Cloudflare tunnel → havola: `.run/tunnel.log` |
| `.run/stop-db.cmd` | Faqat bazani to'xtatish |

> `hammasini-boshlash.vbs` — **terminal oynasi ochilmaydi**: hammasi fon
> rejimida ishlaydi, chiqishlar esa yuqoridagi `.log` fayllariga yoziladi.
> Alohida `.cmd` fayllarni ikki marta bosib ishga tushirsangiz — o'sha buyruq
> oynasi ochiq qoladi (yopsangiz, jarayon ham to'xtaydi).

Tunnel qayta ishga tushsa **havola o'zgaradi** — yangi manzilni
`.env` dagi `ALLOWED_ORIGINS` ga qo'shib, serverni qayta ishga tushiring
(aks holda brauzer CORS xatosi bilan kirishga ruxsat bermaydi).

> **Xavfsizlik:** tunnel ochilganda CRM butun internetga ochiladi. Havolani
> yuborishdan oldin `admin` parolini albatta o'zgartiring va ishingiz
> tugagach tunnelni yoping.

## Sotuv bo'limi: ikkita yo'nalish

Sotuv bo'limi **Ingliz tili** va **PMT** (Prezident maktabiga tayyorlov)
yo'nalishlariga bo'lingan. Voronkalari bir xil emas — har birining Kanban
ustunlari alohida:

| # | Ingliz tili | PMT |
|---|---|---|
| 1 | Yangi lidlar | Yangi lidlar |
| 2 | Bog'lanishga urinilmoqda | Bog'lanishga urinilmoqda |
| 3 | Ma'lumot berildi | Aloqa o'rnatildi / Saralandi |
| 4 | Level Testga yozildi | Testga yozildi |
| 5 | Kelmadi | Testga kelmadi |
| 6 | Test topshirdi | Test topshirdi |
| 7 | Yo'nalish tanlandi | Sinov darsida |
| 8 | Sinov darsida | Qaror jarayonida |
| 9 | Qaror jarayonida | To'lov kutilyapti |
| 10 | To'lov jarayonida | To'lov jarayonida |
| 11 | To'lov yopildi | To'lov yopildi |
| 12 | Muvaffaqiyatsiz sotuv | Muvaffaqiyatsiz sotuv |
| 13 | Sifatsiz lid | Sifatsiz lid |

Ustunlar ikki joyda ta'riflanadi va **bir xil bo'lishi shart**:
`js/app.js` → `LEAD_COLUMN_SETS`, `server/services/leadStages.js` → `STAGE_SETS`.
Bosqich `id` si bazadagi qiymat (`leads.status`) — uni o'zgartirmang, faqat
`label` ni tahrirlang.

Bir yo'nalishda bor bosqich ikkinchisida yo'q bo'lishi mumkin. Lid boshqa
yo'nalishga o'tkazilsa, `normalizeLeadStatus(status, lang)` uni eng yaqin
mavjud bosqichga tushiradi — hech bir lid ustunsiz qolib ketmaydi. Voronka
(Statistika) ham tanlangan yo'nalishning bosqichlarini ko'rsatadi.

## Texnologiyalar

- Frontend: HTML, CSS, vanilla JavaScript (build kerak emas)
- Backend: Express.js + PostgreSQL
- Auth: JWT (sessiyalar bazada saqlanadi)

## API

| Endpoint | Tavsif |
|----------|--------|
| `GET /api/health` | Server holati |
| `POST /api/auth/login` | Kirish |
| `GET /api/state` | Barcha ma'lumotlar |
| `PATCH /api/state` | Ma'lumotlarni saqlash |
| `POST /api/leads` | Lid webhook (landing sahifalardan) |
| `POST /api/telegram/lead-webhook` | Telegram guruhidan lid |
| `POST /api/meta/webhook` | Meta (Facebook/Instagram) Lead Ads |

Integratsiya namunasi: `integrations/mavriyat-lead-webhook.js`

## Dizayn tizimi

Barcha ranglar bitta joyda — `css/styles.css` faylining boshidagi `:root`
blokida. Brendni o'zgartirish uchun faqat shu qiymatlarni tahrirlash kifoya:

```css
--brand: #27519F;        /* asosiy ko'k — logotip belgisidan olingan */
--brand-dark: #1D3E7D;   /* bosilgan/hover holati */
--brand-light: #E7EEF9;  /* ochiq fon (teglar, faol elementlar) */
--surface: #FFFFFF;      /* kartalar — oq */
--bg: #F4F7FB;           /* sahifa foni */
--text: #16233B;         /* asosiy matn — logotip matnining qorasi */
```

Ranglar tasodifiy tanlanmagan: `#27519F` va `#16233B` — `mavr` logotipining
o'zidan piksel bo'yicha olingan aniq qiymatlar.

- Shrift: **Inter** (Google Fonts orqali).
- Burchaklar: `--radius-sm: 10px`, `--radius: 14px`, `--radius-lg: 18px`.
- Qorong'i rejim: `[data-theme="dark"]` bloki (yuqoridagi tokenlar qayta
  belgilanadi). Rejim `js/theme.js` orqali `mv_theme` kalitida saqlanadi.
- Logotip — rasmiy `mavr` logotipi:

  | Fayl | Qayerda |
  |---|---|
  | `images/mavr-logo.png` | yon menyu, kirish va ro'yxatdan o'tish sahifalari |
  | `images/mavr-logo-dark.png` | qorong'i rejim (matn oq, belgi yorug'roq ko'k) |
  | `images/mavr-icon.png` (512×512) | brauzer yorlig'i (tab), `apple-touch-icon` |
  | `favicon.ico` (16–64px) | eski brauzerlar va qidiruv natijalari uchun |

  Fayllar `public/images/` ga ham nusxalangan. Logotip yangilansa, shu
  fayllarni almashtirish kifoya — kodda boshqa joyni o'zgartirish shart emas.

> Eski `--purple*` nomlari `:root` da ko'k rangga alias qilib qoldirilgan —
> kodning chetida qolib ketgan joy ham to'g'ri rang oladi.

## Asl loyihadan farqlari

| Nima | Holat |
|---|---|
| Brend nomi | `Myhomework.uz` → **`Mavriyat.uz`** (barcha sarlavha, matn, hujjat va env qiymatlarida) |
| Rang sxemasi | binafsha → **oq · ko'k · qora** |
| Shrift | Plus Jakarta Sans → **Inter** |
| Logotip | PNG → yangi **SVG** (yorug'/qorong'i variantlari bilan) |
| Yon menyu | faol bo'lim endi to'liq ko'k "tabletka" |
| `localStorage` kalitlari | `mh_*` → **`mv_*`** |
| npm paket nomi | `admin-panel` → `mavriyat-crm` |
| `better-sqlite3` paketi | `package.json` dan olib tashlandi — kodda hech qayerda ishlatilmaydi (loyiha PostgreSQL'da ishlaydi), lekin native build talab qilgani uchun Windows'da `npm install` ni to'xtatib qo'yardi |
| Aniqlanmagan CSS o'zgaruvchilari | `--primary`, `--card-bg`, `--bg-secondary`, `--text-primary` va h.k. `:root` da to'ldirildi (aslida ishlatilar, lekin belgilanmagan edi) |

## Tekshirish kerak (biznes qarori)

Quyidagilar nusxada **Mavriyat** nomiga o'tkazilgan, lekin haqiqiy hujjat va
hisoblar bilan solishtirib chiqilishi kerak:

1. **Shartnoma matnlari** — `server/data/contractTemplate.js`,
   `server/data/contractTemplateRussian.js`, `server/services/contractPdf.js`
   ichida yuridik shaxs nomi `"Mavriyat" MCHJ` deb yozilgan. Rasmiy MCHJ nomi
   boshqacha bo'lsa, shu uch faylni tuzating.
2. **Lid manbalari** — `Homework` / `Domwork` nomlari **ataylab
   o'zgartirilmagan**: bular tashqi landing saytlardan keladigan manba
   yorliqlari (`server/routes/leads.js`, `js/app.js` dagi manba aniqlash).
   Yangi saytlar ulanganda shu nomlar ham yangilanadi.
3. **Maxfiy kalitlar** — `.env` dagi `JWT_SECRET`, `LEADS_WEBHOOK_SECRET`,
   Eskiz (SMS), Meta va Telegram kalitlari **yangi akkauntlardan** olinishi
   kerak; asl loyihanikini ko'chirmang.
4. **O'quvchi mobil ilovasi** (`student-app`) bu nusxaga kiritilmagan —
   CRM'ning "Mobil ilova" bo'limi kontentni boshqaradi, lekin `/student`
   ilovasi ochilmaydi. Kerak bo'lsa ilova alohida ko'chiriladi.

## Environment

```
PORT=3000
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/mavriyat
JWT_SECRET=...
LEADS_WEBHOOK_SECRET=...
ALLOWED_ORIGINS=https://mavriyat.uz,https://www.mavriyat.uz
```

To'liq ro'yxat — `.env.example`.
