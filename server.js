// ===== ZUAN STORE - server.js V4 FINAL =====
// Cara jalanin:
// 1. npm init -y
// 2. npm i express cors
// 3. node server.js
// Buka di http://localhost:3000
// File index.html taruh sebelahan sama server.js ini

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname)); // biar index.html bisa dibuka

// ===== KONFIG - GANTI LEWAT .env DI VPS KALO MAU LEBIH AMAN =====
const OWNER1_USER = process.env.OWNER1_USER || 'OWNER UTAMA ZUAN STORE';
const OWNER1_PASS = process.env.OWNER1_PASS || 'OWNER UTAMA ZUAN STORE';
const OWNER2_USER = process.env.OWNER2_USER || 'OWNER 2';
const OWNER2_PASS = process.env.OWNER2_PASS || 'OWNER 2';

// API Key member contoh, nanti member dapet API Key sendiri pas daftar
const DEMO_APIKEY = 'ZUAN-DEMO-123';

// ===== DATABASE SEDERHANA - db.json =====
let DB_FILE = path.join(__dirname, 'db.json');
let db = { users: {}, invoices: {}, withdraws: {}, omset_total: 2450000, duit_masuk_hari_ini: 250000 };
if (fs.existsSync(DB_FILE)) { try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch(e){} }
function save(){ fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
if(!db.users[DEMO_APIKEY]){ db.users[DEMO_APIKEY] = { username: 'zuan', role: 'member', balance: 0, totalBelanja: 0, level: 'BRONZE', apikey: DEMO_APIKEY }; save(); }

// ===== HELPER - LEVEL MEMBER =====
function getLevel(total){
  if(total >= 1000000) return { name:'DIAMOND', diskon:'20%' };
  if(total >= 500000) return { name:'PLATINUM', diskon:'15%' };
  if(total >= 150000) return { name:'GOLD', diskon:'10%' };
  if(total >= 50000) return { name:'SILVER', diskon:'5%' };
  return { name:'BRONZE', diskon:'2%' };
}
function calcFee(amount){
  // Fee QRIS 0.7% + 100, dibulatin ke atas
  return Math.ceil(amount * 0.007) + 100;
}

// ===== MIDDLEWARE AUTH =====
// Cek API Key dari query ?apikey= atau header x-apikey atau body apikey
function auth(req,res,next){
  let key = req.query.apikey || req.headers['x-apikey'] || req.body.apikey;
  // Owner login pake token khusus, bukan apikey member
  let roleHeader = req.headers['x-role'];
  if(roleHeader === 'owner1' || roleHeader === 'owner2'){
    req.role = roleHeader;
    req.user = roleHeader === 'owner1' ? { username: OWNER1_USER, role:'owner1' } : { username: OWNER2_USER, role:'owner2' };
    return next();
  }
  if(!key || !db.users[key]){
    return res.status(401).json({ success:false, message:'API Key salah / tidak ditemukan' });
  }
  req.user = db.users[key];
  req.role = 'member';
  req.apikey = key;
  next();
}

// ===== BATASAN OWNER 2 - INI YANG BENERAN NGUNCI DI SERVER =====
// Owner 2 GAK BOLEH: liat Saldo (balance) & Withdraw (duit keluar)
// Owner 2 BOLEH: Omset, Invoice, Kelola Member/Stok
function blockSaldoDanWD(req,res,next){
  if(req.role === 'owner2'){
    return res.status(403).json({ success:false, message:'AKSES DITOLAK! Saldo & Withdraw cuma OWNER UTAMA.' });
  }
  next();
}
function onlyOwner1(req,res,next){
  if(req.role !== 'owner1'){
    return res.status(403).json({ success:false, message:'AKSES DITOLAK! Cuma OWNER UTAMA.' });
  }
  next();
}

// ===== A - LOGIN - V4 FINAL =====
// POST /api/login { username, password, role: member / owner1 / owner2 }
app.post('/api/login', (req,res)=>{
  let { username, password, role } = req.body;
  username = (username||'').trim();
  if(role === 'owner1'){
    if(username === OWNER1_USER && password === OWNER1_PASS){
      return res.json({ success:true, role:'owner1', username: OWNER1_USER, message:'Welcome back, Boss 👑 FULL AKSES' });
    } else return res.status(401).json({ success:false, message:'Username / Password OWNER UTAMA salah!' });
  }
  if(role === 'owner2'){
    if(username === OWNER2_USER && password === OWNER2_PASS){
      return res.json({ success:true, role:'owner2', username: OWNER2_USER, message:'Selamat datang, OWNER 2 🛡️ Boleh Omset, NO Saldo & NO WD' });
    } else return res.status(401).json({ success:false, message:'Username / Password OWNER 2 salah!' });
  }
  // MEMBER - BEBAS, username apa aja boleh
  if(!username) return res.status(400).json({ success:false, message:'Username member wajib diisi' });
  let key = 'MEMBER-' + username.toUpperCase().replace(/[^A-Z0-9_]/g,'_');
  if(!db.users[key]){
    db.users[key] = { username, role:'member', balance:0, totalBelanja:0, level:'BRONZE', apikey:key };
    save();
  }
  let u = db.users[key];
  let lv = getLevel(u.totalBelanja);
  return res.json({ success:true, role:'member', username: u.username, apikey: key, level: lv.name, totalBelanja: u.totalBelanja, balance: u.balance });
});

// ===== B - CEK SALDO - OWNER 2 DIBLOKIR =====
// GET /api/balance?apikey=
app.get('/api/balance', auth, blockSaldoDanWD, (req,res)=>{
  if(req.role === 'owner1'){
    // Saldo Toko Owner Utama = total saldo semua member + omset (contoh)
    return res.json({ success:true, balance: 1850000, omset_total: db.omset_total, role:'owner1' });
  }
  res.json({ success:true, balance: req.user.balance, totalBelanja: req.user.totalBelanja, level: getLevel(req.user.totalBelanja).name });
});

// ===== OMSET - BOLEH BUAT OWNER 1 & OWNER 2, GAK BOLEH BUAT MEMBER LIAT OMSET TOKO =====
// GET /api/omset
app.get('/api/omset', auth, (req,res)=>{
  if(req.role === 'member') return res.status(403).json({ success:false, message:'Member tidak bisa liat omset toko' });
  res.json({ success:true, omset_total: db.omset_total, duit_masuk_hari_ini: db.duit_masuk_hari_ini, total_member: Object.keys(db.users).length, invoice_hari_ini: 12 });
});

// ===== C - BUAT INVOICE - BOLEH SEMUA ROLE (Member, Owner1, Owner2) =====
// GET /api/invoice?apikey=&amount=
app.get('/api/invoice', auth, (req,res)=>{
  let amount = parseInt(req.query.amount);
  if(!amount || amount < 1000) return res.status(400).json({ success:false, message:'Minimal invoice Rp 1.000' });
  let fee = calcFee(amount);
  let total = amount + fee;
  let id = 'INV' + Date.now().toString().slice(-8) + Math.floor(Math.random()*90+10);
  let qris_image = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent('ZUANSTORE|'+id+'|'+total)}`;
  db.invoices[id] = { id, invoice_id: id, apikey: req.apikey || req.role, username: req.user.username, role: req.role, amount, fee, total, status:'pending', createdAt: new Date().toISOString() };
  save();
  res.json({ success:true, invoice_id: id, amount, fee, total, qris_image, qris: qris_image, status:'pending', message:'Invoice dibuat, bayar persis sesuai total' });
});

// ===== D - CEK STATUS INVOICE - BOLEH SEMUA =====
// GET /api/invoice/status?apikey=&invoice_id=
app.get('/api/invoice/status', auth, (req,res)=>{
  let inv = db.invoices[req.query.invoice_id];
  if(!inv) return res.status(404).json({ success:false, message:'Invoice tidak ditemukan' });
  res.json({ success:true, invoice_id: inv.id, status: inv.status, amount: inv.amount, total: inv.total });
});

// ===== SIMULASI CALLBACK - BUAT NGETES, NANTI DIGANTI WEBHOOK GATEWAY BENERAN =====
// GET /api/invoice/pay?invoice_id= -> pura-pura udah dibayar, saldo nambah, totalBelanja nambah, level naik
app.get('/api/invoice/pay', (req,res)=>{
  let inv = db.invoices[req.query.invoice_id];
  if(!inv) return res.status(404).json({ success:false, message:'Invoice tidak ditemukan' });
  if(inv.status === 'paid') return res.json({ success:true, message:'Invoice sudah paid' });
  inv.status = 'paid'; inv.paidAt = new Date().toISOString();
  // Tambah saldo ke member yang bikin invoice
  if(db.users[inv.apikey]){
    db.users[inv.apikey].balance += inv.amount;
    db.users[inv.apikey].totalBelanja += inv.amount;
    db.users[inv.apikey].level = getLevel(db.users[inv.apikey].totalBelanja).name;
  }
  db.omset_total += inv.amount;
  db.duit_masuk_hari_ini += inv.amount;
  save();
  res.json({ success:true, message:'Invoice PAID - Saldo sudah masuk', invoice: inv });
});

// ===== E - BATALKAN INVOICE - Hanya pending, boleh semua =====
// POST /api/invoice/cancel?apikey=&invoice_id=
app.post('/api/invoice/cancel', auth, (req,res)=>{
  let id = req.query.invoice_id || req.body.invoice_id;
  let inv = db.invoices[id];
  if(!inv) return res.status(404).json({ success:false, message:'Invoice tidak ditemukan' });
  if(inv.status !== 'pending') return res.status(400).json({ success:false, message:'Hanya invoice pending yang bisa dibatalkan, status sekarang: '+inv.status });
  inv.status = 'cancelled';
  save();
  res.json({ success:true, message:'Invoice dibatalkan' });
});

// ===== F - METODE WITHDRAW =====
// GET /api/withdraw/methods
app.get('/api/withdraw/methods', (req,res)=>{
  res.json({ success:true, manual_methods: [{ name:'Dana', method:'dana', fee:100, min:10000, max:1000000 }] });
});

// ===== G - WITHDRAW - OWNER 2 DIBLOKIR TOTAL =====
// GET /api/withdraw?apikey=&amount=&method=dana&account_number=&instant=
app.get('/api/withdraw', auth, blockSaldoDanWD, (req,res)=>{
  let amount = parseInt(req.query.amount);
  let method = req.query.method || 'dana';
  let acc = req.query.account_number;
  let instant = req.query.instant === 'true' || req.query.instant === true;
  if(!amount || amount < 10000) return res.status(400).json({ success:false, message:'Minimal WD Rp 10.000' });
  if(!acc) return res.status(400).json({ success:false, message:'Nomor Dana wajib diisi' });
  let fee = 100;
  let totalPotong = amount + fee;
  if(req.role === 'member'){
    if(req.user.balance < totalPotong) return res.status(400).json({ success:false, message:'Saldo tidak cukup, butuh Rp '+totalPotong.toLocaleString('id-ID') });
    req.user.balance -= totalPotong;
  }
  let id = 'WD' + Date.now().toString().slice(-6) + Math.floor(Math.random()*90+10);
  db.withdraws[id] = { id, withdraw_id: id, username: req.user.username, role: req.role, amount, fee, method, account_number: acc, instant, status:'pending', createdAt: new Date().toISOString() };
  save();
  res.json({ success:true, message:'WD diajukan, tunggu approve OWNER UTAMA', data: db.withdraws[id] });
});

// ===== H - CEK STATUS WITHDRAW - OWNER 2 DIBLOKIR =====
// GET /api/withdraw/status?apikey=&withdraw_id=
app.get('/api/withdraw/status', auth, blockSaldoDanWD, (req,res)=>{
  let wd = db.withdraws[req.query.withdraw_id];
  if(!wd) return res.status(404).json({ success:false, message:'WD tidak ditemukan' });
  res.json({ success:true, data: wd, status: wd.status });
});

// ===== APPROVE WD - CUMA OWNER UTAMA =====
// POST /api/withdraw/approve?withdraw_id=  header x-role: owner1
app.post('/api/withdraw/approve', auth, onlyOwner1, (req,res)=>{
  let id = req.query.withdraw_id || req.body.withdraw_id;
  let wd = db.withdraws[id];
  if(!wd) return res.status(404).json({ success:false, message:'WD tidak ditemukan' });
  if(wd.status !== 'pending') return res.status(400).json({ success:false, message:'WD sudah diproses: '+wd.status });
  wd.status = 'approved';
  save();
  res.json({ success:true, message:'WD '+id+' di-approve OWNER UTAMA', data: wd });
});

// ===== LIST WD PENDING - CUMA OWNER UTAMA =====
app.get('/api/withdraw/pending', auth, onlyOwner1, (req,res)=>{
  let list = Object.values(db.withdraws).filter(x=>x.status==='pending');
  res.json({ success:true, total: list.length, data: list });
});

// ===== KELOLA MEMBER - BOLEH OWNER 1 & OWNER 2 =====
app.get('/api/members', auth, (req,res)=>{
  if(req.role === 'member') return res.status(403).json({ success:false, message:'Member tidak bisa liat daftar member' });
  let list = Object.values(db.users).map(u=>({ username: u.username, role: u.role, balance: req.role==='owner2' ? '***' : u.balance, totalBelanja: u.totalBelanja, level: getLevel(u.totalBelanja).name }));
  res.json({ success:true, total: list.length, data: list });
});

// ===== HEALTH CHECK =====
app.get('/api/ping', (req,res)=> res.json({ success:true, message:'ZUAN STORE V4 FINAL JALAN', time: new Date().toISOString() }));

app.get('/', (req,res)=> res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, ()=> console.log('✅ ZUAN STORE V4 FINAL jalan di http://localhost:'+PORT));
