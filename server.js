const 【entity-express¦canonical_name=express】 = require('【entity-express¦canonical_name=express】');
const session = require('【entity-express¦canonical_name=express】-session');
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const app = 【entity-express¦canonical_name=express】();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'zuan-admin-123';
const TOKEN_SECRET = 'zuan-store-secret-123';

// SIMPAN TOKEN DI MEMORY: token -> userId
const tokens = new Map();
function makeToken(userId){
  const t = crypto.randomBytes(32).toString('hex');
  tokens.set(t, userId);
  return t;
}
function getUserId(req){
  // 1. CEK TOKEN DULU (dari frontend baru)
  const auth = req.headers['authorization'] || '';
  if(auth.startsWith('Bearer ')){
    const token = auth.slice(7);
    if(tokens.has(token)) return tokens.get(token);
  }
  // 2. FALLBACK KE SESSION LAMA (biar gak jebol yang lama)
  if(req.session && req.session.userId) return req.session.userId;
  return null;
}

app.use(【entity-express¦canonical_name=express】.json({ limit: '10mb' }));
app.use(【entity-express¦canonical_name=express】.urlencoded({ extended: true, limit: '10mb' }));

// CORS - WAJIB ADA Authorization!
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(session({
  secret: TOKEN_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, sameSite: 'none', secure: true }
}));

const db = new sqlite3.Database(path.join(__dirname, 'database.db'));
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT, email TEXT UNIQUE, whatsapp TEXT, password TEXT,
    photo TEXT DEFAULT '', is_thanks INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER,
    order_code TEXT, package_name TEXT, price INTEGER,
    status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.all("PRAGMA table_info(users)", (err, cols) => {
    if (err) return;
    const names = cols.map(c => c.name);
    if (!names.includes('photo')) db.run("ALTER TABLE users ADD COLUMN photo TEXT DEFAULT ''");
    if (!names.includes('is_thanks')) db.run("ALTER TABLE users ADD COLUMN is_thanks INTEGER DEFAULT 0");
  });
});

// REGISTER - SEKARANG NGIRIM TOKEN!
app.post('/api/register', async (req, res) => {
  const { name, email, whatsapp, password, photo } = req.body;
  if (!name || !email || !password) return res.json({ success: false, error: 'Lengkapi data!' });
  const hashed = await bcrypt.hash(password, 10);
  db.run("INSERT INTO users (name, email, whatsapp, password, photo) VALUES (?,?,?,?,?)",
    [name, email, whatsapp || '', hashed, photo || ''],
    function(err) {
      if (err) return res.json({ success: false, error: 'Email sudah terdaftar!' });
      req.session.userId = this.lastID;
      const token = makeToken(this.lastID);
      res.json({ success: true, token, user: { id: this.lastID, name, email, whatsapp, photo: photo || '' } });
    }
  );
});

// LOGIN - SEKARANG NGIRIM TOKEN!
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get("SELECT * FROM users WHERE email = ?", [email], async (err, user) => {
    if (!user) return res.json({ success: false, error: 'Email tidak ditemukan!' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, error: 'Password salah!' });
    req.session.userId = user.id;
    const token = makeToken(user.id);
    res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, photo: user.photo || '' } });
  });
});

app.get('/api/me', (req, res) => {
  const uid = getUserId(req);
  if (!uid) return res.json({ loggedIn: false });
  db.get("SELECT id, name, email, whatsapp, photo FROM users WHERE id = ?", [uid], (err, user) => {
    if (!user) return res.json({ loggedIn: false });
    res.json({ loggedIn: true, user });
  });
});

app.post('/api/logout', (req, res) => {
  const auth = req.headers['authorization'] || '';
  if(auth.startsWith('Bearer ')) tokens.delete(auth.slice(7));
  req.session.destroy(() => res.json({ success: true }));
});

app.post('/api/update-photo', (req, res) => {
  const uid = getUserId(req);
  if (!uid) return res.json({ success: false, error: 'Belum login' });
  const { photo } = req.body;
  if (!photo) return res.json({ success: false, error: 'Foto kosong' });
  db.run("UPDATE users SET photo = ? WHERE id = ?", [photo, uid], (err) => {
    if (err) return res.json({ success: false });
    res.json({ success: true, photo });
  });
});

app.post('/api/order', (req, res) => {
  const uid = getUserId(req);
  if (!uid) return res.json({ success: false, error: 'Belum login' });
  const { package_name, price } = req.body;
  const order_code = 'ZUAN-' + Date.now().toString().slice(-6);
  db.run("INSERT INTO orders (user_id, order_code, package_name, price, status) VALUES (?,?,?,?, 'pending')",
    [uid, order_code, package_name, price],
    function(err) {
      if (err) return res.json({ success: false });
      res.json({ success: true, order_code });
    }
  );
});

app.get('/api/my-orders', (req, res) => {
  const uid = getUserId(req);
  if (!uid) return res.json({ success: false });
  db.all("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC", [uid], (err, rows) => {
    res.json({ success: true, orders: rows || [] });
  });
});

app.get('/api/thanks', (req, res) => {
  db.all("SELECT name, photo FROM users WHERE is_thanks = 1 AND photo != '' LIMIT 3", (err, rows) => {
    if (err) return res.json([]);
    res.json(rows || []);
  });
});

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
app.post('/api/admin/users', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false });
  db.all("SELECT id, name, email, whatsapp, photo, is_thanks, created_at FROM users ORDER BY id DESC", (err, rows) => {
    if (err) return res.json({ success: false });
    res.json({ success: true, users: rows || [] });
  });
});
app.post('/api/admin/set-thanks', (req, res) => {
  if (req.body.key !== ADMIN_KEY) return res.json({ success: false });
  const { userId, value } = req.body;
  db.run("UPDATE users SET is_thanks = ? WHERE id = ?", [value ? 1 : 0, userId], (err) => {
    res.json({ success: !err });
  });
});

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

app.listen(PORT, () => {
  console.log(`ZUAN STORE jalan di port ${PORT}`);
});
