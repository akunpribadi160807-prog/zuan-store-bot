// =========================================================
// [BLOK KONFIGURASI UTAMA - EDIT LINK SERVER VPS DI SINI]
// =========================================================
const CONFIG = {
    // Ganti URL di bawah ini dengan link HTTPS dari Cloudflare Tunnel VPS Abang
    // Pastikan TIDAK ADA garis miring (/) di paling belakang link
    API_URL: "https://observations-understanding-minority-control.trycloudflare.com"
};

// Fungsi penghubung otomatis agar semua halaman bisa konek & simpan sesi login lintas domain
async function apiRequest(endpoint, method = 'GET', bodyData = null) {
    const options = {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
    };
    if (bodyData) {
        options.body = JSON.stringify(bodyData);
    }
    const response = await fetch(CONFIG.API_URL + endpoint, options);
    return response;
}
// === [AKHIR BLOK KONFIGURASI] ===
