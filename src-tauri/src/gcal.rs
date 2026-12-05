//! Google Calendar lewat OAuth untuk aplikasi desktop (redirect loopback + PKCE).
//!
//! - Client ID, Client Secret, dan refresh token disimpan di Windows Credential Manager
//!   (crate `keyring`) dan TIDAK pernah dikirim ke tampilan (JS).
//! - Access token hanya disimpan di memori.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::{distributions::Alphanumeric, Rng};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

const KEYRING_SERVICE: &str = "desktop-ku-google-calendar";
const KEYRING_USER: &str = "default";
const SCOPE: &str = "https://www.googleapis.com/auth/calendar.events";
const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const EVENTS_URL: &str = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const LOGIN_TIMEOUT: Duration = Duration::from_secs(300);

// Kode error yang diterjemahkan oleh tampilan.
const NOT_CONNECTED: &str = "NOT_CONNECTED";
const LOGIN_EXPIRED: &str = "LOGIN_EXPIRED";

#[derive(Serialize, Deserialize)]
struct Creds {
    client_id: String,
    client_secret: String,
    refresh_token: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
    refresh_token: Option<String>,
}

static ACCESS: Mutex<Option<(String, Instant)>> = Mutex::new(None);

// ---------- penyimpanan aman ----------

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| format!("Credential Manager: {e}"))
}

fn load_creds() -> Option<Creds> {
    let raw = entry().ok()?.get_password().ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_creds(c: &Creds) -> Result<(), String> {
    let raw = serde_json::to_string(c).map_err(|e| e.to_string())?;
    entry()?
        .set_password(&raw)
        .map_err(|e| format!("Gagal menyimpan login: {e}"))
}

fn forget() {
    if let Ok(e) = entry() {
        let _ = e.delete_credential();
    }
    *ACCESS.lock().unwrap() = None;
}

// ---------- utilitas ----------

fn random_string(n: usize) -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(n)
        .map(char::from)
        .collect()
}

fn form_body(params: &[(&str, &str)]) -> String {
    url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(params)
        .finish()
}

fn net_err(e: reqwest::Error) -> String {
    format!("Gagal menghubungi Google: {e}")
}

fn open_browser(url: &str) -> Result<(), String> {
    std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Gagal membuka browser: {e}"))
}

// ---------- server kecil untuk menangkap redirect login ----------

const PAGE_OK: &str = r#"<!doctype html><meta charset="utf-8"><title>Desktop Ku</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;background:#F8D9CF;font-family:monospace;color:#2B1A2E;text-align:center">
<h1 style="color:#E754A1">Berhasil terhubung!</h1><p>Google Calendar sudah tersambung ke Desktop Ku.<br>Tab ini boleh ditutup.</p></body>"#;

const PAGE_FAIL: &str = r#"<!doctype html><meta charset="utf-8"><title>Desktop Ku</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;background:#F8D9CF;font-family:monospace;color:#2B1A2E;text-align:center">
<h1 style="color:#8E44AD">Login dibatalkan</h1><p>Kembali ke Desktop Ku dan coba lagi.</p></body>"#;

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

/// Baca satu permintaan dari browser. `None` = bukan redirect login (mis. favicon), tunggu lagi.
fn handle_redirect(mut stream: TcpStream, state: &str) -> Option<Result<String, String>> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).ok()?;
    let request = String::from_utf8_lossy(&buf[..n]);
    let path = request.lines().next()?.split_whitespace().nth(1)?.to_string();
    let url = url::Url::parse(&format!("http://127.0.0.1{path}")).ok()?;
    let get = |k: &str| url.query_pairs().find(|(key, _)| key == k).map(|(_, v)| v.into_owned());

    let result = if let Some(err) = get("error") {
        Err(format!("Login dibatalkan ({err})"))
    } else if let Some(code) = get("code") {
        if get("state").as_deref() == Some(state) {
            Ok(code)
        } else {
            Err("Respons login tidak cocok. Coba lagi.".to_string())
        }
    } else {
        respond(&mut stream, "404 Not Found", "");
        return None;
    };

    respond(&mut stream, "200 OK", if result.is_ok() { PAGE_OK } else { PAGE_FAIL });
    Some(result)
}

fn wait_for_code(listener: TcpListener, state: &str) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + LOGIN_TIMEOUT;
    while Instant::now() < deadline {
        match listener.accept() {
            Ok((stream, _)) => {
                if let Some(result) = handle_redirect(stream, state) {
                    return result;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Waktu login habis (5 menit). Coba lagi.".to_string())
}

// ---------- token ----------

async fn request_token(params: &[(&str, &str)]) -> Result<TokenResponse, String> {
    let res = reqwest::Client::new()
        .post(TOKEN_URL)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(params))
        .send()
        .await
        .map_err(net_err)?;
    if !res.status().is_success() {
        let body: Value = res.json().await.unwrap_or(Value::Null);
        return Err(match body["error"].as_str().unwrap_or("unknown") {
            "invalid_grant" => LOGIN_EXPIRED.to_string(),
            "invalid_client" => "Client ID atau Client Secret salah.".to_string(),
            other => format!("Google menolak permintaan: {other}"),
        });
    }
    res.json().await.map_err(|e| e.to_string())
}

fn cache_token(tok: &TokenResponse) {
    let expires = Instant::now() + Duration::from_secs(tok.expires_in.saturating_sub(60));
    *ACCESS.lock().unwrap() = Some((tok.access_token.clone(), expires));
}

async fn access_token() -> Result<String, String> {
    let cached = ACCESS.lock().unwrap().clone();
    if let Some((token, expires)) = cached {
        if Instant::now() < expires {
            return Ok(token);
        }
    }
    let c = load_creds().ok_or(NOT_CONNECTED)?;
    let result = request_token(&[
        ("client_id", c.client_id.as_str()),
        ("client_secret", c.client_secret.as_str()),
        ("refresh_token", c.refresh_token.as_str()),
        ("grant_type", "refresh_token"),
    ])
    .await;
    match result {
        Ok(tok) => {
            cache_token(&tok);
            Ok(tok.access_token)
        }
        Err(e) => {
            if e == LOGIN_EXPIRED {
                forget();
            }
            Err(e)
        }
    }
}

async fn check(res: reqwest::Response) -> Result<Value, String> {
    let status = res.status();
    let body: Value = res.json().await.unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(body);
    }
    if status.as_u16() == 401 {
        *ACCESS.lock().unwrap() = None;
    }
    Err(format!(
        "Google Calendar error {}: {}",
        status.as_u16(),
        body["error"]["message"].as_str().unwrap_or("")
    ))
}

// ---------- perintah untuk tampilan ----------

#[derive(Serialize)]
pub struct Status {
    connected: bool,
}

#[derive(Serialize)]
pub struct CalEvent {
    id: String,
    title: String,
    start: String,
    end: String,
    all_day: bool,
}

#[tauri::command]
pub fn gcal_status() -> Status {
    Status { connected: load_creds().is_some() }
}

/// Buka login Google di browser, tunggu redirect, simpan refresh token.
#[tauri::command]
pub async fn gcal_connect(client_id: String, client_secret: String) -> Result<(), String> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret.trim().to_string();
    if client_id.is_empty() || client_secret.is_empty() {
        return Err("Isi Client ID dan Client Secret dulu.".to_string());
    }

    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}");
    let verifier = random_string(64);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = random_string(24);

    let url = url::Url::parse_with_params(
        AUTH_URL,
        &[
            ("client_id", client_id.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("response_type", "code"),
            ("scope", SCOPE),
            ("code_challenge", challenge.as_str()),
            ("code_challenge_method", "S256"),
            ("access_type", "offline"),
            ("prompt", "consent"),
            ("state", state.as_str()),
        ],
    )
    .map_err(|e| e.to_string())?;
    open_browser(url.as_str())?;

    let code = tauri::async_runtime::spawn_blocking(move || wait_for_code(listener, &state))
        .await
        .map_err(|e| e.to_string())??;

    let tok = request_token(&[
        ("code", code.as_str()),
        ("client_id", client_id.as_str()),
        ("client_secret", client_secret.as_str()),
        ("redirect_uri", redirect.as_str()),
        ("grant_type", "authorization_code"),
        ("code_verifier", verifier.as_str()),
    ])
    .await?;
    let refresh_token = tok
        .refresh_token
        .clone()
        .ok_or("Google tidak memberi refresh token. Coba hubungkan ulang.")?;
    save_creds(&Creds { client_id, client_secret, refresh_token })?;
    cache_token(&tok);
    Ok(())
}

/// Putuskan: cabut token di Google (kalau bisa) lalu hapus dari Credential Manager.
#[tauri::command]
pub async fn gcal_disconnect() -> Result<(), String> {
    if let Some(c) = load_creds() {
        let _ = reqwest::Client::new()
            .post(REVOKE_URL)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(form_body(&[("token", c.refresh_token.as_str())]))
            .send()
            .await;
    }
    forget();
    Ok(())
}

/// Acara di kalender utama antara `time_min` dan `time_max` (RFC 3339).
#[tauri::command]
pub async fn gcal_events(time_min: String, time_max: String) -> Result<Vec<CalEvent>, String> {
    let token = access_token().await?;
    let url = url::Url::parse_with_params(
        EVENTS_URL,
        &[
            ("timeMin", time_min.as_str()),
            ("timeMax", time_max.as_str()),
            ("singleEvents", "true"),
            ("orderBy", "startTime"),
            ("maxResults", "250"),
        ],
    )
    .map_err(|e| e.to_string())?;
    let res = reqwest::Client::new()
        .get(url)
        .bearer_auth(&token)
        .send()
        .await
        .map_err(net_err)?;
    let body = check(res).await?;

    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    let when = |v: &Value| v["dateTime"].as_str().or(v["date"].as_str()).unwrap_or_default().to_string();
    Ok(body["items"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter(|e| e["status"].as_str() != Some("cancelled"))
                .map(|e| CalEvent {
                    id: text(&e["id"]),
                    title: e["summary"].as_str().unwrap_or("(tanpa judul)").to_string(),
                    start: when(&e["start"]),
                    end: when(&e["end"]),
                    all_day: e["start"]["date"].is_string(),
                })
                .collect()
        })
        .unwrap_or_default())
}

/// Tambah acara ke kalender utama. Seharian: start/end = "YYYY-MM-DD" (end eksklusif);
/// selain itu start/end = waktu RFC 3339 lengkap dengan zona waktu.
#[tauri::command]
pub async fn gcal_add_event(title: String, all_day: bool, start: String, end: String) -> Result<(), String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("Judul acara masih kosong.".to_string());
    }
    let token = access_token().await?;
    let key = if all_day { "date" } else { "dateTime" };
    let time = |v: String| {
        let mut m = Map::new();
        m.insert(key.to_string(), Value::String(v));
        Value::Object(m)
    };
    let mut body = Map::new();
    body.insert("summary".into(), Value::String(title.to_string()));
    body.insert("start".into(), time(start));
    body.insert("end".into(), time(end));

    let res = reqwest::Client::new()
        .post(EVENTS_URL)
        .bearer_auth(&token)
        .json(&Value::Object(body))
        .send()
        .await
        .map_err(net_err)?;
    check(res).await.map(|_| ())
}
