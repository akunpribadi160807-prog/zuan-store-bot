// =================================================
// [BLOK 1: IMPORT & SETUP] - ZUAN STORE - server.js
// =================================================
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();
const os = require('os');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// GANTI INI SAMA KUNCI ADMIN LU YANG LAMA!
const ADMIN_KEY = process.env.ADMIN_KEY || 'zuan-admin-123';

// =================================================
// [BLOK 2: MIDDLEWARE]
// =================================================
app.use(express.json({ limit: '10mb' })); // limit gede biar foto base64 muat
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// CORS biar Github Pages bisa nembak VPS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(session({
  secret: 'zuan-store-secret-123',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, sameSite: 'none', secure: true }
}));

// =================================================
// [BLOK 3: DATABASE]
// =================================================
const db = new sqlite3.Database(path.join(__dirname, 'database.db'));

db.serialize(() => {
  // TABEL USERS - UDAH ADA photo + is_thanks
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT UNIQUE,
    whatsapp TEXT,
    password TEXT,
    photo TEXT DEFAULT '',
    is_thanks INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // TABEL ORDERS - PUNYA LU YANG LAMA
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    order_code TEXT,
    package_name TEXT,
    price INTEGER,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // MIGRASI: buat user lama yang belum punya kolom photo
  db.all("PRAGMA table_info(users)", (err, cols) => {
    if (err) return;
    const names = cols.map(c => c.name);
    if (!names.includes('photo')) db.run("ALTER TABLE users ADD COLUMN photo TEXT DEFAULT ''");
    if (!names.includes('is_thanks')) db.run("ALTER TABLE users ADD COLUMN is_thanks INTEGER DEFAULT 0");
  });
});

// =================================================
// [BLOK 4: AUTH - REGISTER / LOGIN / ME / LOGOUT]
// =================================================

// REGISTER - UDAH BISA TERIMA photo
app.post('/api/register', async (req, res) => {
  const { name, email, whatsapp, password, photo } = req.body;
  if (!name || !email || !password) return res.json({ success: false, error: 'Lengkapi data!' });

  const hashed = await bcrypt.hash(password, 10);
  db.run(
    "INSERT INTO users (name, email, whatsapp, password, photo) VALUES (?,?,?,?,?)",
    [name, email, whatsapp || '', hashed, photo || ''],
    function(err) {
      if (err) return res.json({ success: false, error: 'Email sudah terdaftar!' });
      req.session.userId = this.lastID;
      res.json({ success: true, user: { id: this.lastID, name, email, whatsapp, photo: photo || '' } });
    }
  );
});

// LOGIN - UDAH BAWA photo
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get("SELECT * FROM users WHERE email = ?", [email], async (err, user) => {
    if (!user) return res.json({ success: false, error: 'Email tidak ditemukan!' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, error: 'Password salah!' });
    req.session.userId = user.id;
    res.json({ success: true, user: { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, photo: user.photo || '' } });
  });
});

// CEK LOGIN
app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ loggedIn: false });
  db.get("SELECT id, name, email, whatsapp, photo FROM users WHERE id = ?", [req.session.userId], (err, user) => {
    if (!user) return res.json({ loggedIn: false });
    res.json({ loggedIn: true, user });
  });
});

// LOGOUT
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ success: true }));
});

// GANTI PP SENDIRI DARI DASHBOARD - BARU
app.post('/api/update-photo', (req, res) => {
  if (!req.session.userId) return res.json({ success: false, error: 'Belum login' });
  const { photo } = req.body;
  if (!photo) return res.json({ success: false, error: 'Foto kosong' });
  db.run("UPDATE users SET photo = ? WHERE id = ?", [photo, req.session.userId], (err) => {
    if (err) return res.json({ success: false });
    res.json({ success: true, photo });
  });
});

// =================================================
// [BLOK 5: ORDER]
// =================================================
app.post('/api/order', (req, res) => {
  if (!req.session.userId) return res.json({ success: false, error: 'Belum login' });
  const { package_name, price } = req.body;
  const order_code = 'ZUAN-' + Date.now().toString().slice(-6);
  db.run(
    "INSERT INTO orders (user_id, order_code, package_name, price, status) VALUES (?,?,?,?, 'pending')",
    [req.session.userId, order_code, package_name, price],
    function(err) {
      if (err) return res.json({ success: false });
      res.json({ success: true, order_code });
    }
  );
});

app.get('/api/my-orders', (req, res) => {
  if (!req.session.userId) return res.json({ success: false });
  db.all("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC", [req.session.userId], (err, rows) => {
    res.json({ success: true, orders: rows || [] });
  });
});

// =================================================
// [BLOK 6: THANKS TO - BARU]
// =================================================
app.get('/api/thanks', (req, res) => {
  db.all("SELECT name, photo FROM users WHERE is_thanks = 1 AND photo != '' LIMIT 3", (err, rows) => {
    if (err) return res.json([]);
    res.json(rows || []);
  });
});

// =================================================
// [BLOK 7: ADMIN]
// =================================================
app.post('/api/admin/orders', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false, error: 'Kunci salah!' });
  db.all(`SELECT orders.*, users.name as user_name FROM orders LEFT JOIN users ON orders.user_id = users.id ORDER BY orders.id DESC`, (err, rows) => {
    res.json({ success: true, orders: rows || [] });
  });
});

app.post('/api/admin/approve', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false });
  db.run("UPDATE orders SET status = 'done' WHERE id = ?", [req.body.orderId], (err) => {
    res.json({ success: !err });
  });
});

// ADMIN LIAT SEMUA MEMBER - BARU
app.post('/api/admin/users', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false });
  db.all("SELECT id, name, email, whatsapp, photo, is_thanks, created_at FROM users ORDER BY id DESC", (err, rows) => {
    if (err) return res.json({ success: false });
    res.json({ success: true, users: rows || [] });
  });
});

// ADMIN SET THANKS TO - BARU
app.post('/api/admin/set-thanks', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false });
  const { userId, value } = req.body;
  db.run("UPDATE users SET is_thanks = ? WHERE id = ?", [value ? 1 : 0, userId], (err) => {
    res.json({ success: !err });
  });
});

// =================================================
// [BLOK 8: SERVER STATS - PUNYA LU YANG LAMA]
// =================================================
app.get('/api/server-stats', (req, res) => {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  res.json({
    cpu: Math.round(os.loadavg()[0] * 10),
    cores: os.cpus().length,
    ram: Math.round((usedMem / totalMem) * 100),
    ram_detail: (usedMem / 1024 / 1024 / 1024).toFixed(1) + ' GB / ' + (totalMem / 1024 / 1024 / 1024).toFixed(1) + ' GB',
    uptime: Math.floor(os.uptime() / 3600) + ' jam ' + Math.floor((os.uptime() % 3600) / 60) + ' menit'
  });
});

// =================================================
// [BLOK 9: JALANIN SERVER]
// =================================================
app.listen(PORT, () => {
  console.log(`ZUAN STORE jalan di port ${PORT}`);
});
