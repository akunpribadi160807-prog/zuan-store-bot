const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');

const app = express();
const PORT = 20101; // Bisa diganti sesuai port VPS Abang

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'rahasia-nexushost-super-aman-2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // Login tahan 24 jam
}));

// Koneksi & Pembuatan Tabel Database Otomatis
const db = new sqlite3.Database('./database.sqlite', (err) => {
    if (err) console.error('Gagal konek database:', err.message);
    else console.log('Terhubung ke SQLite Database.');
});

db.serialize(() => {
    // Tabel Users
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        whatsapp TEXT NOT NULL,
        password TEXT NOT NULL,
        role TEXT DEFAULT 'member'
    )`);

    // Tabel Orders
    db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        package_name TEXT NOT NULL,
        price INTEGER NOT NULL,
        status TEXT DEFAULT 'Menunggu Pembayaran',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id)
    )`);
});

// ================= API ROUTES =================

// 1. Register Akun Baru
app.post('/api/register', async (req, res) => {
    const { name, email, whatsapp, password } = req.body;
    if (!name || !email || !whatsapp || !password) {
        return res.status(400).json({ error: 'Semua kolom wajib diisi!' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const sql = `INSERT INTO users (name, email, whatsapp, password) VALUES (?, ?, ?, ?)`;

    db.run(sql, [name, email, whatsapp, hashedPassword], function(err) {
        if (err) {
            return res.status(400).json({ error: 'Email sudah terdaftar!' });
        }
        req.session.user = { id: this.lastID, name, email, whatsapp, role: 'member' };
        res.json({ success: true, user: req.session.user });
    });
});

// 2. Login Akun
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    db.get(`SELECT * FROM users WHERE email = ?`, [email], async (err, user) => {
        if (err || !user) {
            return res.status(400).json({ error: 'Email tidak ditemukan!' });
        }
        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return res.status(400).json({ error: 'Password salah!' });
        }
        req.session.user = {
            id: user.id,
            name: user.name,
            email: user.email,
            whatsapp: user.whatsapp,
            role: user.role
        };
        res.json({ success: true, user: req.session.user });
    });
});

// 3. Cek Sesi Login & Ambil Data Pesanan User
app.get('/api/me', (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ loggedIn: false });
    }
    db.all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.session.user.id], (err, orders) => {
        res.json({
            loggedIn: true,
            user: req.session.user,
            orders: orders || []
        });
    });
});

// 4. Buat Pesanan Baru
app.post('/api/order', (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Silakan login terlebih dahulu!' });
    }
    const { package_name, price } = req.body;
    const order_code = 'INV-' + Math.floor(100000 + Math.random() * 900000);

    const sql = `INSERT INTO orders (order_code, user_id, package_name, price) VALUES (?, ?, ?, ?)`;
    db.run(sql, [order_code, req.session.user.id, package_name, price], function(err) {
        if (err) return res.status(500).json({ error: 'Gagal membuat pesanan' });
        res.json({
            success: true,
            order_code,
            user: req.session.user
        });
    });
});

// 5. Logout
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});
// 6. Real-Time Hardware Monitor VPS Asli
const os = require('os');
app.get('/api/server-stats', (req, res) => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const ramPercent = Math.round((usedMem / totalMem) * 100);

    const cpus = os.cpus();
    const loadAvg = os.loadavg()[0];
    const cpuLoad = Math.min(100, Math.max(1, Math.round((loadAvg / cpus.length) * 100)));

    const upSec = os.uptime();
    const days = Math.floor(upSec / 86400);
    const hours = Math.floor((upSec % 86400) / 3600);
    const mins = Math.floor((upSec % 3600) / 60);

    res.json({
        cpuLoad: cpuLoad,
        cpuCores: cpus.length,
        platform: os.platform().toUpperCase(),
        ramPercent: ramPercent,
        ramUsed: (usedMem / (1024 ** 3)).toFixed(1),
        ramTotal: (totalMem / (1024 ** 3)).toFixed(1),
        uptime: `${days}h ${hours}j ${mins}m`
    });
});
// =========================================================
// [BLOK API ADMIN: KELOLA SEMUA PESANAN & STATUS]
// =========================================================
const ADMIN_SECRET_KEY = "zuanadmin2026"; // Ganti sandi khusus admin Abang di sini

app.post('/api/admin/orders', (req, res) => {
    const { adminKey } = req.body;
    if (adminKey !== ADMIN_SECRET_KEY) {
        return res.status(403).json({ error: 'Kunci Admin salah!' });
    }
    const sql = `
        SELECT orders.*, users.name AS user_name, users.email AS user_email 
        FROM orders 
        JOIN users ON orders.user_id = users.id 
        ORDER BY orders.id DESC
    `;
    db.all(sql, [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Gagal mengambil data order' });
        res.json({ success: true, orders: rows });
    });
});

app.post('/api/admin/approve', (req, res) => {
    const { adminKey, orderId } = req.body;
    if (adminKey !== ADMIN_SECRET_KEY) {
        return res.status(403).json({ error: 'Akses ditolak!' });
    }
    db.run(`UPDATE orders SET status = 'Lunas & Aktif' WHERE id = ?`, [orderId], function(err) {
        if (err) return res.status(500).json({ error: 'Gagal update status' });
        res.json({ success: true });
    });
});
// === [AKHIR BLOK API ADMIN] ===

// Jalankan Server
app.listen(PORT, () => {
    console.log(`Server NexusHost berjalan di http://localhost:${PORT}`);
});
