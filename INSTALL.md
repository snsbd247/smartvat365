# SmartVAT365 — ইনস্টল গাইড

স্ট্যাক: **Laravel 12 (PHP 8.2+)** ব্যাকেন্ড · **React 19 + Vite** ফ্রন্টেন্ড · **MySQL / MariaDB** ডেটাবেস।
React আগে থেকেই `public/build` এ বিল্ড করা থাকে, তাই সার্ভারে **Node.js লাগে না**।

---

## ক) লোকাল PC (Windows 10)

### প্রয়োজন
- **XAMPP** (PHP 8.2 + MySQL/MariaDB): https://www.apachefriends.org
- Composer: শুধু ডেভেলপার পিসিতে, কোড আপডেটের জন্য
- Node.js: শুধু ডেভেলপার পিসিতে, React বিল্ডের জন্য

### প্রথমবার সেটআপ
1. XAMPP Control Panel থেকে **MySQL** Start করুন।
2. `http://localhost/phpmyadmin` এ গিয়ে ডেটাবেস বানান: `smartvat365` (collation `utf8mb4_unicode_ci`)।
3. প্রজেক্ট ফোল্ডারে `.env.example` কপি করে `.env` বানান, তারপর DB-এর লাইনগুলো ঠিক করুন:
   ```
   DB_CONNECTION=mysql
   DB_DATABASE=smartvat365
   DB_USERNAME=root
   DB_PASSWORD=
   ```
4. প্রজেক্ট ফোল্ডারে PowerShell খুলে চালান:
   ```powershell
   C:\xampp\php\php.exe artisan key:generate
   ```
   ```powershell
   C:\xampp\php\php.exe artisan migrate
   ```
   ```powershell
   C:\xampp\php\php.exe artisan smartvat:install
   ```
   শেষ কমান্ডটা কোম্পানির নাম, BIN আর অ্যাডমিন ইউজার জিজ্ঞেস করবে।
   (শুধু টেস্ট করতে চাইলে `smartvat:install` এর বদলে `artisan db:seed` দিন। এতে ডেমো কোম্পানি তৈরি হবে আর লগইন `DEMO_LOGIN.txt` ফাইলে থাকবে।)

### প্রতিদিন চালানো
- **`start-local.bat`** এ ডাবল ক্লিক করুন। ব্রাউজারে `http://localhost:8000` খুলবে।
- একই নেটওয়ার্কের অন্য পিসি থেকে ব্যবহার করতে চাইলে `start-local.bat` এ `--host=127.0.0.1` এর জায়গায় `--host=0.0.0.0` দিন। তারপর অন্য পিসি থেকে `http://<এই-পিসির-IP>:8000` এ ঢুকুন।

---

## খ) শেয়ার্ড cPanel হোস্টিং

### ১. ডেভেলপার পিসিতে আপলোডের জন্য প্যাকেজ বানান
```powershell
npm run build
```
```powershell
php ..\_tools\composer.phar install --no-dev --optimize-autoloader
```
তারপর পুরো ফোল্ডার zip করুন। **বাদ দেবেন:** `node_modules`, `.env`, `DEMO_LOGIN.txt`, `storage/logs/*`।

### ২. cPanel এ প্রস্তুতি
1. **MultiPHP Manager** থেকে ডোমেইনের PHP ভার্সন **8.2 বা তার বেশি** দিন।
   **Select PHP Version → Extensions** এ এগুলো চালু আছে কিনা দেখুন: `pdo_mysql, mbstring, openssl, fileinfo, intl, zip, curl`।
2. **MySQL Databases** থেকে ডেটাবেস ও ইউজার বানান, ইউজারকে **ALL PRIVILEGES** দিন।
   (cPanel নামের আগে প্রিফিক্স যোগ করে, যেমন `cpuser_smartvat`)

### ৩. ফাইল আপলোড
**File Manager** দিয়ে zip টা `public_html` এর **বাইরে** আপলোড করে extract করুন, যেমন `/home/cpuser/smartvat`।

এরপর দুইটা উপায়ের যেকোনো একটা:
- **উপায় ১ (সবচেয়ে ভালো):** **Domains** (বা Subdomains) থেকে ডোমেইনের **Document Root** দিন `smartvat/public`।
- **উপায় ২ (Document Root বদলানো না গেলে):**
  1. `smartvat/public` এর ভেতরের সব ফাইল (`.htaccess` সহ) `public_html` এ কপি করুন।
  2. `public_html/index.php` খুলে দুই জায়গায় পাথ বদলান:
     ```php
     require __DIR__.'/../smartvat/vendor/autoload.php';
     $app = require_once __DIR__.'/../smartvat/bootstrap/app.php';
     ```
     (`maintenance.php` এর লাইনেও `/../smartvat/storage/...` দিন)

### ৪. `.env` সেট করা
`smartvat/.env.example` কপি করে `.env` বানান:
```
APP_NAME=SmartVAT365
APP_ENV=production
APP_DEBUG=false
APP_URL=https://your-domain.com
APP_TIMEZONE=Asia/Dhaka

DB_CONNECTION=mysql
DB_HOST=localhost
DB_DATABASE=cpuser_smartvat
DB_USERNAME=cpuser_smartvat
DB_PASSWORD=********

SESSION_DRIVER=database
SESSION_SECURE_COOKIE=true
```

### ৫. ডেটাবেস তৈরি ও প্রথম ইউজার
**cPanel → Terminal** থাকলে:
```bash
cd ~/smartvat
php artisan key:generate --force
php artisan migrate --force
php artisan smartvat:install
php artisan config:cache
php artisan route:cache
```
**Terminal না থাকলে:** লোকাল পিসিতে migrate আর install চালান। তারপর phpMyAdmin থেকে ডেটাবেস **Export** করে cPanel এর phpMyAdmin এ **Import** করুন।
`APP_KEY` এর মানও লোকাল `.env` থেকে কপি করে দিন।

### ৬. পারমিশন
`storage` আর `bootstrap/cache` ফোল্ডারে **775** দিন।

### আপডেট দেওয়ার নিয়ম
নতুন কোড আপলোড করুন (`.env` আর `storage` রেখে দিন)। তারপর `php artisan migrate --force` আর `php artisan config:cache` চালান।

---

## ব্যাকআপ
- সফটওয়্যার থেকে: **Settings → Backup → Download Backup** (admin)। পুরো ডেটাবেস একটা `.sql.gz` ফাইলে নামবে। (এক installation-এ একাধিক company থাকলে এই বাটন কাজ করবে না, তখন নিচের কমান্ড ব্যবহার করুন।)
- স্বয়ংক্রিয় দৈনিক ব্যাকআপ: cPanel → **Cron Jobs**-এ দিনে একবার চালান (Windows-এ Task Scheduler দিয়ে):
  ```
  php /home/USER/smartvat365/artisan smartvat:backup --keep=14
  ```
  ফাইল জমা হয় `storage/app/backups` ফোল্ডারে, সবশেষ ১৪টা রাখা হয়। মাঝে মাঝে এগুলো সার্ভারের বাইরে কপি করে রাখুন।
- রিস্টোর: phpMyAdmin → ডেটাবেস বাছুন → **Import** → `.sql.gz` ফাইল। (ডেটাবেসের সব ডেটা ফাইলের ডেটা দিয়ে বদলে যাবে।)
- cPanel-এর নিজের **Backup → Download a MySQL Database Backup**-ও ব্যবহার করা যায়।
- লোকাল: phpMyAdmin → Export, অথবা:
  ```powershell
  C:\xampp\mysql\bin\mysqldump.exe -u root smartvat365 > backup.sql
  ```

## ইউজার রোল
| Role | কী করতে পারে |
|---|---|
| admin | সব কিছু + ইউজার, কোম্পানি, অর্থবছর |
| manager | এন্ট্রি + অনুমোদন / বাতিল / ডিলিট |
| operator | এন্ট্রি ও এডিট (Draft অবস্থায়) |
| viewer | শুধু দেখা ও রিপোর্ট |
