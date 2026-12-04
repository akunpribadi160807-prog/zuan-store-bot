const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const db = new sqlite3.Database('./database.db');
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, whatsapp TEXT, photo TEXT, password TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  db.run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product TEXT, price INTEGER, status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
});

const tokens = new Map();
function makeToken() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function getEmail(body) { return (body.email || body.username || body.name || '').toString().trim().toLowerCase(); }
function getPassword(body) { return (body.password || body.pass || '').toString().trim(); }
function getName(body) { return (body.name || body.username || body.email || '').toString().trim(); }

app.post('/api/register', (req, res) => {
  const email = getEmail(req.body);
  const password = getPassword(req.body);
  const name = getName(req.body);
  const whatsapp = (req.body.whatsapp || '').toString().trim();
  if (!email || !password) return res.json({ success: false, message: 'Isi email dan password!' });
  db.run("INSERT INTO users (name, email, whatsapp, password) VALUES (?,?,?,?)", [name, email, whatsapp, password], function(err){
    if (err) return res.json({ success: false, message: 'Email sudah terdaftar!' });
    const token = makeToken(); tokens.set(token, this.lastID);
    res.json({ success: true, token, user: { id: this.lastID, name, email, whatsapp } });
  });
});

app.post('/api/login', (req, res) => {
  const email = getEmail(req.body);
  const password = getPassword(req.body);
  if (!email || !password) return res.json({ success: false, message: 'Isi email dan password!' });
  db.get("SELECT * FROM users WHERE LOWER(email) = ?", [email], (err, user) => {
    if (!user) return res.json({ success: false, message: 'Email belum terdaftar!' });
    if (user.password !== password) return res.json({ success: false, message: 'Password salah!' });
    const token = makeToken(); tokens.set(token, user.id);
    res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp, photo: user.photo } });
  });
});

app.get('/api/me', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ','');
  const uid = tokens.get(token);
  if (!uid) return res.json({ success: false });
  db.get("SELECT id, name, email, whatsapp, photo FROM users WHERE id = ?", [uid], (err, user) => {
    res.json({ success: true, user });
  });
});

app.post('/api/order', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ','');
  const uid = tokens.get(token);
  const product = (req.body.product || req.body.name || '').toString();
  const price = parseInt(req.body.price || 0);
  if (!product) return res.json({ success: false, message: 'Produk kosong!' });
  const finalUid = uid || 0;
  db.run("INSERT INTO orders (user_id, product, price, status) VALUES (?,?,?,?)", [finalUid, product, price, 'pending'], function(err){
    if (err) return res.json({ success: false, message: 'Gagal order!' });
    res.json({ success: true, message: 'Order berhasil!', order_id: this.lastID });
  });
});

app.get('/api/my-orders', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ','');
  const uid = tokens.get(token);
  if (!uid) return res.json({ success: false, orders: [] });
  db.all("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC", [uid], (err, rows) => {
    res.json({ success: true, orders: rows || [] });
  });
});

app.get('/api/thanks', (req, res) => {
  res.json({ success: true, message: 'Makasih udah order di Zuan Store!' });
});

app.get('/api/server-stats', (req, res) => {
  db.get("SELECT COUNT(*) as total_users FROM users", (e, u) => {
    db.get("SELECT COUNT(*) as total_orders FROM orders", (e2, o) => {
      res.json({ success: true, total_users: u?.total_users || 0, total_orders: o?.total_orders || 0 });
    });
  });
});

app.listen(PORT, () => console.log('Server jalan di port ' + PORT));
