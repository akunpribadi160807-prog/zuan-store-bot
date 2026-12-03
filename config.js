// =========================================================
// [BLOK KONFIGURASI UTAMA - ZUAN STORE - UDAH FIX TOKEN]
// =========================================================
const CONFIG = {
    API_URL: "https://attractions-bedrooms-likes-raising.trycloudflare.com",
};

function getToken(){ return localStorage.getItem('zuan_token'); }

function saveSession(token, user){
  if(token) localStorage.setItem('zuan_token', token);
  if(user) localStorage.setItem('zuan_user', JSON.stringify(user));
}

function clearSession(){
  localStorage.removeItem('zuan_token');
  localStorage.removeItem('zuan_user');
}

async function apiRequest(endpoint, method = 'GET', bodyData = null) {
    const token = getToken();
    const headers = { 'Content-Type': 'application/json' };
    if(token) headers['Authorization'] = 'Bearer ' + token;
    const options = { method: method, headers: headers };
    if (bodyData) options.body = JSON.stringify(bodyData);
    const response = await fetch(CONFIG.API_URL + endpoint, options);
    return response;
}
// === [AKHIR BLOK KONFIGURASI] ===
