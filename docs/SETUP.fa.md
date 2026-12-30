# راه‌اندازی Osero Lens

همه سرویس‌ها پلن رایگان دارند. در هیچ مرحله‌ای کارت بانکی وارد نکنید و پلن پولی را فعال نکنید. کلیدها را فقط در صفحه تنظیمات همان سرویس وارد کنید، نه در گفت‌وگو و نه داخل فایل‌های پروژه.

زمان لازم: حدود ۳۰ دقیقه کار شما، به‌علاوه مدتی که اولین استخراج خودش اجرا می‌شود.

## ۱. مخزن GitHub

1. در github.com یک مخزن **Public** با نام `osero-lens` بسازید. گزینه‌های README، .gitignore و License را خالی بگذارید.
2. فایل zip را روی کامپیوتر باز کنید و در پوشه پروژه این دستورها را بزنید (به‌جای USER نام کاربری خودتان):

```bash
git init -b main
git add .
git commit -m "Osero Lens"
git remote add origin https://github.com/USER/osero-lens.git
git push -u origin main
```

مخزن باید Public باشد تا GitHub Actions رایگان بماند. در تب **Actions** باید اجرای «Tests» سبز شود.

## ۲. دیتابیس Neon

1. در neon.com حساب رایگان بسازید و یک پروژه با نام `osero-lens` درست کنید.
2. **Connect** را بزنید، گزینه **Connection pooling** را روشن کنید و رشته‌ای را که با `postgresql://` شروع می‌شود کپی کنید. این مقدار `DATABASE_URL` است.

جدول‌ها را خود برنامه می‌سازد.

## ۳. توکن Envio

1. در envio.dev وارد شوید و به صفحه API Tokens بروید: https://envio.dev/app/api-tokens
2. یک توکن بسازید و کپی کنید. این مقدار `ENVIO_API_TOKEN` است.

## ۴. کلیدها در GitHub

در مخزن به **Settings > Secrets and variables > Actions** بروید و با **New repository secret** این دو را بسازید:

| نام | مقدار |
| --- | --- |
| `DATABASE_URL` | رشته Neon |
| `ENVIO_API_TOKEN` | توکن Envio |

`RPC_ETHEREUM` و `RPC_BASE` اختیاری‌اند. اگر نودهای عمومی کند بودند، آدرس رایگان خودتان را اضافه کنید.

## ۵. اولین استخراج تاریخچه

1. در تب **Actions**، گزینه **Sync data** و سپس **Run workflow** را بزنید و زمان را `300` بگذارید.
2. مرحله «Check connections» باید برای هر پنج شبکه و دیتابیس `ok` نشان بدهد.
3. در پایان، جدول Coverage باید `100%` و `gaps` برابر `0` باشد. اگر کمتر بود، دوباره اجرا کنید؛ از آخرین بلاک ادامه می‌دهد.
4. سپس **Verify data** را یک بار اجرا کنید. این مرحله داده را با منبع دوم مقایسه می‌کند.

عددهای صفحه Capital فقط وقتی منتشر می‌شوند که هر چهار بررسی `pass` باشند. اگر یکی `hold` بود، همان خط دلیل را می‌گوید.

از این به بعد Sync هر ساعت و Verify هر روز خودکار اجرا می‌شود. GitHub زمان‌بندی مخزنی را که ۶۰ روز تغییری نداشته باشد متوقف می‌کند؛ برای ادامه، در تب Actions دکمه Enable را بزنید.

## ۶. سایت در Vercel

1. در vercel.com با همان حساب GitHub وارد شوید و پلن **Hobby** را انتخاب کنید.
2. **Add New > Project** را بزنید و مخزن `osero-lens` را وارد کنید.
3. در **Environment Variables** همان `DATABASE_URL` و `ENVIO_API_TOKEN` را اضافه کنید. پیشوند `NEXT_PUBLIC_` نگذارید.
4. **Deploy** را بزنید.

پلن Hobby فقط برای استفاده غیرتجاری است. اگر سایت حامی مالی یا تبلیغ گرفت، باید پلن عوض شود.

## ۷. بررسی قبل از انتشار

- در Tag Check آدرس خودتان را وارد کنید و Drops تخمینی را با عدد برنامه Osero مقایسه کنید.
- در Method بررسی کنید که هیچ شبکه‌ای gap ندارد.
- یک هفته سایت را فقط برای خودتان نگه دارید و بعد لینک را عمومی کنید.

## اجرای محلی

```bash
npm ci
cp .env.example .env      # دو مقدار را در این فایل بگذارید
set -a; source .env; set +a
npm run doctor
npm run backfill
npm run verify
npm run dev
```

## اگر خطا گرفتید

| پیام | کار لازم |
| --- | --- |
| `HyperSync refused the API token` | توکن Envio را دوباره بسازید و جایگزین کنید |
| `HyperSync answered 429` | سهمیه لحظه‌ای تمام شده؛ اجرای بعدی از همان بلاک ادامه می‌دهد |
| `... node: ...` | نود عمومی جواب نداده؛ دوباره اجرا کنید یا `RPC_ETHEREUM` بگذارید |
| `another run moved the cursor` | دو اجرا هم‌زمان بوده‌اند؛ داده‌ای خراب نشده، یکی را دوباره اجرا کنید |
