use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
  fs::{self, File},
  io::{self, Read},
  path::{Path, PathBuf},
  process::Command,
  time::Duration,
};
use tauri::{Manager, Runtime};

const DEFAULT_PORT: u16 = 55_123;
const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ClientState {
  status: String,
  server_url: Option<String>,
  current_version: String,
  available_version: Option<String>,
  message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateManifest {
  version: String,
  file_name: String,
  sha256: String,
  download_url: String,
}

fn config_path<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<PathBuf, String> {
  app
    .path()
    .app_local_data_dir()
    .map(|directory| directory.join("config").join("server-url.txt"))
    .map_err(|error| format!("Nao foi possivel localizar a configuracao do cliente: {error}"))
}

fn ensure_local_setup_window<R: Runtime>(window: &tauri::WebviewWindow<R>) -> Result<(), String> {
  let url = window
    .url()
    .map_err(|error| format!("Nao foi possivel validar a tela do Cliente: {error}"))?;
  let is_local_asset = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
  if !is_local_asset {
    return Err("Este comando so pode ser executado pela tela local protegida do WHACRI Cliente.".to_string());
  }
  Ok(())
}

fn normalize_server_url(address: &str) -> Result<String, String> {
  let value = address.trim().trim_end_matches('/');
  if value.is_empty() {
    return Err("Informe o nome ou o endereco IP do computador servidor.".to_string());
  }

  let candidate = if value.contains("://") {
    value.to_string()
  } else {
    format!("http://{value}")
  };
  let mut url = tauri::Url::parse(&candidate)
    .map_err(|_| "O endereco do servidor nao e valido.".to_string())?;
  if url.scheme() != "http" {
    return Err("Use um endereco da rede local, por exemplo 192.168.1.10.".to_string());
  }
  if url.host_str().is_none() {
    return Err("O endereco do servidor nao possui um computador valido.".to_string());
  }
  if url.port().is_none() {
    url
      .set_port(Some(DEFAULT_PORT))
      .map_err(|_| "Nao foi possivel aplicar a porta do servidor.".to_string())?;
  }
  url.set_path("");
  url.set_query(None);
  url.set_fragment(None);
  Ok(url.as_str().trim_end_matches('/').to_string())
}

fn http_agent() -> ureq::Agent {
  ureq::AgentBuilder::new()
    .timeout_connect(Duration::from_secs(4))
    .timeout_read(Duration::from_secs(8))
    .timeout_write(Duration::from_secs(8))
    .build()
}

fn ensure_server_available(server_url: &str) -> Result<(), String> {
  let response = http_agent()
    .get(&format!("{server_url}/health"))
    .call()
    .map_err(|_| "Nao foi possivel conectar. Confirme se o WHACRI Servidor esta aberto e se os computadores estao na mesma rede.".to_string())?;
  if response.status() != 200 {
    return Err("O computador informado respondeu, mas o servico WHACRI nao esta disponivel.".to_string());
  }
  Ok(())
}

fn read_manifest(server_url: &str) -> Option<UpdateManifest> {
  http_agent()
    .get(&format!("{server_url}/api/client-update/manifest"))
    .call()
    .ok()?
    .into_json::<UpdateManifest>()
    .ok()
}

fn version_parts(value: &str) -> Vec<u64> {
  value
    .split('.')
    .map(|part| part.split('-').next().unwrap_or("0").parse().unwrap_or(0))
    .collect()
}

fn is_newer_version(candidate: &str, current: &str) -> bool {
  let candidate = version_parts(candidate);
  let current = version_parts(current);
  let length = candidate.len().max(current.len());
  (0..length).find_map(|index| {
    let left = candidate.get(index).copied().unwrap_or(0);
    let right = current.get(index).copied().unwrap_or(0);
    (left != right).then_some(left > right)
  }).unwrap_or(false)
}

fn state_for_server(server_url: String) -> ClientState {
  match ensure_server_available(&server_url) {
    Ok(()) => {
      if let Some(manifest) = read_manifest(&server_url) {
        if is_newer_version(&manifest.version, CURRENT_VERSION) {
          return ClientState {
            status: "update".to_string(),
            server_url: Some(server_url),
            current_version: CURRENT_VERSION.to_string(),
            available_version: Some(manifest.version),
            message: "Uma nova versao do aplicativo cliente esta disponivel.".to_string(),
          };
        }
      }
      ClientState {
        status: "ready".to_string(),
        server_url: Some(server_url),
        current_version: CURRENT_VERSION.to_string(),
        available_version: None,
        message: "Servidor conectado.".to_string(),
      }
    }
    Err(message) => ClientState {
      status: "offline".to_string(),
      server_url: Some(server_url),
      current_version: CURRENT_VERSION.to_string(),
      available_version: None,
      message,
    },
  }
}

#[tauri::command]
fn client_startup(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<ClientState, String> {
  ensure_local_setup_window(&window)?;
  let path = match config_path(&app) {
    Ok(path) => path,
    Err(message) => return Ok(ClientState {
      status: "setup".to_string(),
      server_url: None,
      current_version: CURRENT_VERSION.to_string(),
      available_version: None,
      message,
    }),
  };

  Ok(match fs::read_to_string(path) {
    Ok(server_url) if !server_url.trim().is_empty() => state_for_server(server_url.trim().to_string()),
    _ => ClientState {
      status: "setup".to_string(),
      server_url: None,
      current_version: CURRENT_VERSION.to_string(),
      available_version: None,
      message: "Informe onde o WHACRI Servidor esta instalado.".to_string(),
    },
  })
}

#[tauri::command]
fn configure_server(app: tauri::AppHandle, window: tauri::WebviewWindow, address: String) -> Result<ClientState, String> {
  ensure_local_setup_window(&window)?;
  let server_url = normalize_server_url(&address)?;
  ensure_server_available(&server_url)?;
  let path = config_path(&app)?;
  if let Some(parent) = path.parent() {
    fs::create_dir_all(parent)
      .map_err(|error| format!("Nao foi possivel criar a configuracao: {error}"))?;
  }
  fs::write(path, &server_url)
    .map_err(|error| format!("Nao foi possivel salvar o endereco do servidor: {error}"))?;
  Ok(state_for_server(server_url))
}

fn download_update(server_url: &str, manifest: &UpdateManifest, destination: &Path) -> Result<(), String> {
  let download_url = if manifest.download_url.starts_with("http://") {
    manifest.download_url.clone()
  } else {
    format!("{server_url}{}", if manifest.download_url.starts_with('/') { "" } else { "/" })
      + &manifest.download_url
  };
  let response = http_agent()
    .get(&download_url)
    .call()
    .map_err(|_| "Nao foi possivel baixar a atualizacao do servidor.".to_string())?;
  let mut reader = response.into_reader();
  let mut file = File::create(destination)
    .map_err(|error| format!("Nao foi possivel criar o instalador temporario: {error}"))?;
  io::copy(&mut reader, &mut file)
    .map_err(|error| format!("O download da atualizacao foi interrompido: {error}"))?;

  let mut downloaded = File::open(destination)
    .map_err(|error| format!("Nao foi possivel validar a atualizacao: {error}"))?;
  let mut hasher = Sha256::new();
  let mut buffer = [0_u8; 64 * 1024];
  loop {
    let read = downloaded.read(&mut buffer)
      .map_err(|error| format!("Nao foi possivel validar a atualizacao: {error}"))?;
    if read == 0 { break; }
    hasher.update(&buffer[..read]);
  }
  let calculated = format!("{:x}", hasher.finalize());
  if calculated.to_lowercase() != manifest.sha256.trim().to_lowercase() {
    let _ = fs::remove_file(destination);
    return Err("A atualizacao baixada nao passou na verificacao de seguranca.".to_string());
  }
  Ok(())
}

#[tauri::command]
fn install_client_update(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
  ensure_local_setup_window(&window)?;
  let server_url = fs::read_to_string(config_path(&app)?)
    .map_err(|_| "A configuracao do Servidor nao foi encontrada.".to_string())?;
  let server_url = normalize_server_url(&server_url)?;
  let manifest = read_manifest(&server_url)
    .ok_or("O servidor nao possui uma atualizacao disponivel.".to_string())?;
  if !is_newer_version(&manifest.version, CURRENT_VERSION) {
    return Err("Este computador ja possui a versao mais recente.".to_string());
  }

  let cache_dir = app
    .path()
    .app_cache_dir()
    .map_err(|error| format!("Nao foi possivel localizar a pasta temporaria: {error}"))?
    .join("updates");
  fs::create_dir_all(&cache_dir)
    .map_err(|error| format!("Nao foi possivel preparar a atualizacao: {error}"))?;
  let file_name = Path::new(&manifest.file_name)
    .file_name()
    .and_then(|name| name.to_str())
    .filter(|name| name.to_lowercase().ends_with(".exe"))
    .ok_or("O nome do instalador publicado nao e valido.".to_string())?;
  let destination = cache_dir.join(file_name);
  download_update(&server_url, &manifest, &destination)?;

  Command::new(&destination)
    .spawn()
    .map_err(|error| format!("Nao foi possivel abrir o instalador da atualizacao: {error}"))?;
  app.exit(0);
  Ok(())
}

pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|app, _, _| {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
      }
    }))
    .invoke_handler(tauri::generate_handler![
      client_startup,
      configure_server,
      install_client_update
    ])
    .run(tauri::generate_context!())
    .expect("error while running Whacri GLPI Client");
}
