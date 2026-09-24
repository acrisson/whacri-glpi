use rand::{distributions::Alphanumeric, Rng};
use std::{
  fs::{self, File, OpenOptions},
  io::Write,
  net::{IpAddr, TcpListener, TcpStream, UdpSocket},
  path::{Path, PathBuf},
  process::{Child, Command, Output, Stdio},
  sync::Mutex,
  thread,
  time::{Duration, Instant},
};
use tauri::{path::BaseDirectory, Manager, Runtime, WebviewWindow};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const POSTGRES_PORT: u16 = 55_432;
const FRONTEND_PORT: u16 = 55_123;

fn local_lan_ip() -> Option<IpAddr> {
  let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
  socket.connect("1.1.1.1:80").ok()?;
  let address = socket.local_addr().ok()?.ip();
  (!address.is_loopback()).then_some(address)
}

#[derive(Default)]
struct ServiceProcesses {
  backend: Option<Child>,
  frontend: Option<Child>,
  postgres: Option<PostgresProcess>,
  stopped: bool,
}

struct PostgresProcess {
  pg_ctl: PathBuf,
  data_dir: PathBuf,
  bin_dir: PathBuf,
}

fn hidden(command: &mut Command) -> &mut Command {
  #[cfg(windows)]
  command.creation_flags(CREATE_NO_WINDOW);
  command
}

fn command_output(command: &mut Command, description: &str) -> Result<Output, String> {
  let output = hidden(command)
    .output()
    .map_err(|error| format!("Nao foi possivel executar {description}: {error}"))?;

  if output.status.success() {
    Ok(output)
  } else {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    Err(format!(
      "Falha ao executar {description} (codigo {}). {}",
      output.status.code().unwrap_or(-1),
      stderr
    ))
  }
}

fn command_status(command: &mut Command, description: &str) -> Result<(), String> {
  let status = hidden(command)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .status()
    .map_err(|error| format!("Nao foi possivel executar {description}: {error}"))?;

  if status.success() {
    Ok(())
  } else {
    Err(format!(
      "Falha ao executar {description} (codigo {}). Consulte o log do aplicativo.",
      status.code().unwrap_or(-1)
    ))
  }
}

fn command_succeeds(command: &mut Command) -> bool {
  hidden(command)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null())
    .status()
    .map(|status| status.success())
    .unwrap_or(false)
}

fn command_status_logged(
  command: &mut Command,
  log_path: &Path,
  description: &str,
) -> Result<(), String> {
  let log = append_log(log_path)?;
  let stderr = log
    .try_clone()
    .map_err(|error| format!("Nao foi possivel preparar o log de {description}: {error}"))?;
  let status = hidden(command)
    .stdin(Stdio::null())
    .stdout(Stdio::from(log))
    .stderr(Stdio::from(stderr))
    .status()
    .map_err(|error| format!("Nao foi possivel executar {description}: {error}"))?;

  if status.success() {
    Ok(())
  } else {
    Err(format!(
      "Falha ao executar {description} (codigo {}). Consulte {}.",
      status.code().unwrap_or(-1),
      log_path.display()
    ))
  }
}

fn append_log(path: &Path) -> Result<File, String> {
  if let Some(parent) = path.parent() {
    fs::create_dir_all(parent)
      .map_err(|error| format!("Nao foi possivel criar a pasta de logs: {error}"))?;
  }
  OpenOptions::new()
    .create(true)
    .append(true)
    .open(path)
    .map_err(|error| format!("Nao foi possivel abrir {}: {error}", path.display()))
}

fn startup_log(path: &Path, message: &str) {
  if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
    let _ = writeln!(file, "{message}");
  }
}

fn update_startup_ui<R: Runtime>(
  app: &tauri::AppHandle<R>,
  title: &str,
  detail: &str,
  progress: u8,
) {
  let Some(window) = app.get_webview_window("main") else {
    return;
  };
  let Ok(title) = serde_json::to_string(title) else {
    return;
  };
  let Ok(detail) = serde_json::to_string(detail) else {
    return;
  };
  let script = format!(
    "window.updateStartupStatus?.({title}, {detail}, {});",
    progress.min(100)
  );
  let _ = window.eval(&script);
}

fn spawn_logged(command: &mut Command, log_path: &Path, description: &str) -> Result<Child, String> {
  let log = append_log(log_path)?;
  let stderr = log
    .try_clone()
    .map_err(|error| format!("Nao foi possivel preparar o log de {description}: {error}"))?;

  hidden(command)
    .stdin(Stdio::null())
    .stdout(Stdio::from(log))
    .stderr(Stdio::from(stderr))
    .spawn()
    .map_err(|error| format!("Nao foi possivel iniciar {description}: {error}"))
}

fn random_secret(length: usize) -> String {
  rand::thread_rng()
    .sample_iter(&Alphanumeric)
    .take(length)
    .map(char::from)
    .collect()
}

fn windows_compatible_path(path: PathBuf) -> PathBuf {
  let value = path.to_string_lossy();
  if let Some(value) = value.strip_prefix(r"\\?\UNC\") {
    return PathBuf::from(format!(r"\\{value}"));
  }
  if let Some(value) = value.strip_prefix(r"\\?\") {
    return PathBuf::from(value);
  }
  path
}

fn read_or_create_secret(path: &Path, length: usize) -> Result<String, String> {
  if path.exists() {
    let value = fs::read_to_string(path)
      .map_err(|error| format!("Nao foi possivel ler {}: {error}", path.display()))?
      .trim()
      .to_string();
    if value.len() >= 32 {
      return Ok(value);
    }
  }

  let value = random_secret(length);
  if let Some(parent) = path.parent() {
    fs::create_dir_all(parent)
      .map_err(|error| format!("Nao foi possivel criar a pasta de configuracao: {error}"))?;
  }
  let mut file = File::create(path)
    .map_err(|error| format!("Nao foi possivel criar {}: {error}", path.display()))?;
  file
    .write_all(value.as_bytes())
    .map_err(|error| format!("Nao foi possivel gravar {}: {error}", path.display()))?;
  Ok(value)
}

fn available_port() -> Result<u16, String> {
  let listener = TcpListener::bind(("127.0.0.1", 0))
    .map_err(|error| format!("Nao foi possivel reservar uma porta local: {error}"))?;
  listener
    .local_addr()
    .map(|address| address.port())
    .map_err(|error| format!("Nao foi possivel identificar a porta local: {error}"))
}

fn wait_for_port(port: u16, child: &mut Child, timeout: Duration, service: &str) -> Result<(), String> {
  let deadline = Instant::now() + timeout;
  while Instant::now() < deadline {
    if TcpStream::connect_timeout(
      &format!("127.0.0.1:{port}")
        .parse()
        .map_err(|error| format!("Porta local invalida: {error}"))?,
      Duration::from_millis(400),
    )
    .is_ok()
    {
      return Ok(());
    }

    if let Some(status) = child
      .try_wait()
      .map_err(|error| format!("Nao foi possivel consultar {service}: {error}"))?
    {
      return Err(format!("{service} encerrou durante a inicializacao ({status})."));
    }
    thread::sleep(Duration::from_millis(300));
  }
  Err(format!("{service} nao respondeu dentro do tempo esperado."))
}

fn postgres_command(executable: &Path, bin_dir: &Path) -> Command {
  let mut command = Command::new(executable);
  let current_path = std::env::var_os("PATH").unwrap_or_default();
  let mut paths = vec![bin_dir.to_path_buf()];
  paths.extend(std::env::split_paths(&current_path));
  if let Ok(joined) = std::env::join_paths(paths) {
    command.env("PATH", joined);
  }
  command
}

fn start_postgres(
  resource_dir: &Path,
  data_dir: &Path,
  log_dir: &Path,
  startup_log_path: &Path,
  password: &str,
  port: u16,
) -> Result<PostgresProcess, String> {
  let bin_dir = resource_dir.join("postgresql").join("bin");
  let initdb = bin_dir.join("initdb.exe");
  let pg_ctl = bin_dir.join("pg_ctl.exe");
  let psql = bin_dir.join("psql.exe");
  let createdb = bin_dir.join("createdb.exe");

  for required in [&initdb, &pg_ctl, &psql, &createdb] {
    if !required.exists() {
      return Err(format!("Componente PostgreSQL ausente: {}", required.display()));
    }
  }

  fs::create_dir_all(data_dir)
    .map_err(|error| format!("Nao foi possivel criar o diretorio do banco: {error}"))?;
  fs::create_dir_all(log_dir)
    .map_err(|error| format!("Nao foi possivel criar o diretorio de logs: {error}"))?;

  if !data_dir.join("PG_VERSION").exists() {
    startup_log(startup_log_path, "Criando o cluster PostgreSQL local...");
    let password_file = data_dir
      .parent()
      .unwrap_or(data_dir)
      .join("initdb-password.tmp");
    fs::write(&password_file, password)
      .map_err(|error| format!("Nao foi possivel preparar a senha do banco: {error}"))?;

    let result = command_status_logged(
      postgres_command(&initdb, &bin_dir)
        .arg("-D")
        .arg(data_dir)
        .arg("-U")
        .arg("postgres")
        .arg("--pwfile")
        .arg(&password_file)
        .arg("--auth-host=scram-sha-256")
        .arg("--auth-local=scram-sha-256")
        .arg("--encoding=UTF8")
        .arg("--locale=C"),
      &log_dir.join("postgresql-init.log"),
      "a criacao do banco local",
    );
    let _ = fs::remove_file(&password_file);
    result?;
    startup_log(startup_log_path, "Cluster PostgreSQL criado.");
  }

  if command_succeeds(
    postgres_command(&pg_ctl, &bin_dir)
      .arg("status")
      .arg("-D")
      .arg(data_dir),
  ) {
    startup_log(
      startup_log_path,
      "PostgreSQL anterior detectado; reiniciando na porta fixa...",
    );
    command_status(
      postgres_command(&pg_ctl, &bin_dir)
        .arg("stop")
        .arg("-D")
        .arg(data_dir)
        .arg("-m")
        .arg("fast")
        .arg("-w")
        .arg("-t")
        .arg("30"),
      "a parada do PostgreSQL anterior",
    )?;
  }

  TcpListener::bind(("127.0.0.1", port)).map_err(|error| {
    format!(
      "A porta fixa {port} do PostgreSQL ja esta sendo usada por outro programa. Feche o outro programa e abra o WHACRI novamente. Detalhe: {error}"
    )
  })?;

  let postgres_log = log_dir.join("postgresql.log");
  startup_log(
    startup_log_path,
    &format!("Porta PostgreSQL fixa: 127.0.0.1:{port}"),
  );
  startup_log(startup_log_path, "Iniciando o PostgreSQL local...");
  command_status_logged(
    postgres_command(&pg_ctl, &bin_dir)
      .arg("start")
      .arg("-D")
      .arg(data_dir)
      .arg("-l")
      .arg(&postgres_log)
      .arg("-o")
      .arg(format!("-h 127.0.0.1 -p {port}"))
      .arg("-w")
      .arg("-t")
      .arg("60"),
    &log_dir.join("postgresql-control.log"),
    "o PostgreSQL local",
  )?;
  startup_log(startup_log_path, "PostgreSQL local iniciado.");

  startup_log(startup_log_path, "Verificando o banco evehx_db...");
  let query = command_output(
    postgres_command(&psql, &bin_dir)
      .env("PGPASSWORD", password)
      .args(["-h", "127.0.0.1", "-p"])
      .arg(port.to_string())
      .args(["-U", "postgres", "-d", "postgres", "-tAc"])
      .arg("SELECT 1 FROM pg_database WHERE datname='evehx_db'"),
    "a verificacao do banco evehx_db",
  )?;

  if String::from_utf8_lossy(&query.stdout).trim() != "1" {
    command_output(
      postgres_command(&createdb, &bin_dir)
        .env("PGPASSWORD", password)
        .args(["-h", "127.0.0.1", "-p"])
        .arg(port.to_string())
        .args(["-U", "postgres", "-E", "UTF8", "evehx_db"]),
      "a criacao do banco evehx_db",
    )?;
  }
  startup_log(startup_log_path, "Banco evehx_db pronto.");

  Ok(PostgresProcess {
    pg_ctl,
    data_dir: data_dir.to_path_buf(),
    bin_dir,
  })
}

fn stop_services(processes: &Mutex<ServiceProcesses>) {
  let Ok(mut processes) = processes.lock() else {
    return;
  };
  if processes.stopped {
    return;
  }
  processes.stopped = true;

  if let Some(child) = processes.frontend.as_mut() {
    let _ = child.kill();
    let _ = child.wait();
  }
  if let Some(child) = processes.backend.as_mut() {
    let _ = child.kill();
    let _ = child.wait();
  }
  if let Some(postgres) = processes.postgres.as_ref() {
    let _ = command_status(
      postgres_command(&postgres.pg_ctl, &postgres.bin_dir)
        .arg("stop")
        .arg("-D")
        .arg(&postgres.data_dir)
        .arg("-m")
        .arg("fast")
        .arg("-w")
        .arg("-t")
        .arg("30"),
      "a parada do PostgreSQL local",
    );
  }
}

fn start_services<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<String, String> {
  let resource_dir = windows_compatible_path(
    app
      .path()
      .resolve("", BaseDirectory::Resource)
      .map_err(|error| format!("Nao foi possivel localizar os componentes instalados: {error}"))?,
  );
  let app_data_dir = windows_compatible_path(
    app
      .path()
      .app_local_data_dir()
      .map_err(|error| format!("Nao foi possivel localizar a pasta de dados: {error}"))?,
  );
  let download_dir = windows_compatible_path(
    app
      .path()
      .download_dir()
      .map_err(|error| format!("Nao foi possivel localizar a pasta Downloads: {error}"))?,
  );
  let config_dir = app_data_dir.join("config");
  let log_dir = app_data_dir.join("logs");
  fs::create_dir_all(&config_dir)
    .map_err(|error| format!("Nao foi possivel criar a configuracao local: {error}"))?;
  fs::create_dir_all(&log_dir)
    .map_err(|error| format!("Nao foi possivel criar os logs locais: {error}"))?;
  let startup_log_path = log_dir.join("startup.log");
  let _ = fs::write(&startup_log_path, "Iniciando os servicos do WHACRI...\n");
  update_startup_ui(
    app,
    "Preparando o banco de dados...",
    "Verificando os arquivos e a configuração do PostgreSQL local.",
    12,
  );

  let db_password = read_or_create_secret(&config_dir.join("database.secret"), 48)?;
  let workflow_key = read_or_create_secret(&config_dir.join("workflow.secret"), 64)?;
  let postgres_port = POSTGRES_PORT;
  let backend_port = available_port()?;
  let frontend_port = FRONTEND_PORT;
  TcpListener::bind(("0.0.0.0", frontend_port)).map_err(|error| {
    format!(
      "A porta de rede {frontend_port} da interface ja esta sendo usada por outro programa. Feche o outro programa e abra o WHACRI novamente. Detalhe: {error}"
    )
  })?;
  let public_url = local_lan_ip()
    .map(|address| format!("http://{address}:{frontend_port}"))
    .unwrap_or_else(|| format!("http://127.0.0.1:{frontend_port}"));
  startup_log(
    &startup_log_path,
    &format!("Servidor local: http://127.0.0.1:{frontend_port}"),
  );
  startup_log(&startup_log_path, &format!("Acesso pela rede: {public_url}"));

  let postgres = start_postgres(
    &resource_dir,
    &app_data_dir.join("postgresql").join("data"),
    &log_dir,
    &startup_log_path,
    &db_password,
    postgres_port,
  )?;
  update_startup_ui(
    app,
    "Banco de dados pronto",
    "O PostgreSQL foi iniciado. Agora estamos carregando os serviços do sistema.",
    45,
  );
  {
    let state = app.state::<Mutex<ServiceProcesses>>();
    state
      .lock()
      .map_err(|_| "Falha ao registrar o PostgreSQL local.".to_string())?
      .postgres = Some(postgres);
  }

  let java = resource_dir.join("java").join("bin").join("java.exe");
  let backend_jar = resource_dir.join("backend").join("mini-glpi-backend.jar");
  if !java.exists() || !backend_jar.exists() {
    return Err("O Java ou o backend nao foi incluido no instalador.".to_string());
  }

  let mut backend = spawn_logged(
    Command::new(&java)
      .current_dir(&app_data_dir)
      .arg("-Dfile.encoding=UTF-8")
      .arg("-jar")
      .arg(&backend_jar)
      .env("SERVER_ADDRESS", "127.0.0.1")
      .env("SERVER_PORT", backend_port.to_string())
      .env(
        "DB_URL",
        format!("jdbc:postgresql://127.0.0.1:{postgres_port}/evehx_db"),
      )
      .env("DB_USERNAME", "postgres")
      .env("DB_PASSWORD", &db_password)
      .env("WORKFLOW_INTERNAL_KEY", &workflow_key)
      .env("BOOTSTRAP_ADMIN_ENABLED", "false")
      .env("JPA_DDL_AUTO", "update")
      .env("JPA_SHOW_SQL", "false")
      .env("WORKFLOW_MAIL_ENABLED", "false"),
    &log_dir.join("backend.log"),
    "o backend",
  )?;
  startup_log(&startup_log_path, "Aguardando o backend Spring Boot...");
  update_startup_ui(
    app,
    "Iniciando o servidor principal...",
    "Carregando regras, usuários, equipamentos e conexões com o banco de dados.",
    58,
  );
  if let Err(error) = wait_for_port(backend_port, &mut backend, Duration::from_secs(90), "O backend") {
    let _ = backend.kill();
    let _ = backend.wait();
    return Err(error);
  }
  {
    let state = app.state::<Mutex<ServiceProcesses>>();
    state
      .lock()
      .map_err(|_| "Falha ao registrar o backend.".to_string())?
      .backend = Some(backend);
  }
  startup_log(&startup_log_path, "Backend Spring Boot pronto.");
  update_startup_ui(
    app,
    "Servidor principal pronto",
    "Preparando a interface que será exibida para você.",
    78,
  );

  let node = resource_dir.join("node").join("node.exe");
  let server = resource_dir.join("node").join("server.cjs");
  let web_dir = resource_dir.join("web");
  if !node.exists() || !server.exists() || !web_dir.join("index.html").exists() {
    return Err("O servidor ou o frontend nao foi incluido no instalador.".to_string());
  }

  let mut frontend = spawn_logged(
    Command::new(&node)
      .current_dir(&app_data_dir)
      .arg(&server)
      .env("NODE_ENV", "production")
      .env("HOST", "0.0.0.0")
      .env("PORT", frontend_port.to_string())
      .env("APP_DIST_DIR", &web_dir)
      .env("APP_DOWNLOAD_DIR", &download_dir)
      .env("APP_PUBLIC_URL", &public_url)
      .env("CLIENT_UPDATE_DIR", resource_dir.join("client-update"))
      .env(
        "SPRING_BOOT_URL",
        format!("http://127.0.0.1:{backend_port}"),
      )
      .env("WORKFLOW_INTERNAL_KEY", &workflow_key)
      .env("ALLOW_CUSTOM_BACKEND_URL", "false")
      .env("WORKFLOW_BACKEND_ENABLED", "false"),
    &log_dir.join("frontend.log"),
    "o servidor do aplicativo",
  )?;
  startup_log(&startup_log_path, "Aguardando o servidor do frontend...");
  update_startup_ui(
    app,
    "Carregando a interface...",
    "Estamos finalizando os componentes visuais do WHACRI.",
    88,
  );
  if let Err(error) = wait_for_port(
    frontend_port,
    &mut frontend,
    Duration::from_secs(30),
    "O servidor do aplicativo",
  ) {
    let _ = frontend.kill();
    let _ = frontend.wait();
    return Err(error);
  }
  {
    let state = app.state::<Mutex<ServiceProcesses>>();
    state
      .lock()
      .map_err(|_| "Falha ao registrar o servidor do aplicativo.".to_string())?
      .frontend = Some(frontend);
  }
  startup_log(&startup_log_path, "Aplicativo pronto.");
  update_startup_ui(
    app,
    "Finalizando a abertura...",
    "Todos os serviços responderam corretamente.",
    97,
  );

  Ok(format!("http://127.0.0.1:{frontend_port}"))
}

fn show_startup_error<R: Runtime>(window: &WebviewWindow<R>, message: &str) {
  let value = serde_json::to_string(message)
    .unwrap_or_else(|_| "\"Falha desconhecida ao iniciar o aplicativo.\"".to_string());
  let script = format!(
    "document.body.innerHTML='<main style=\"font-family:Segoe UI,sans-serif;max-width:680px;margin:80px auto;padding:32px\"><h1>WHACRI nao conseguiu iniciar</h1><p id=\"startup-error\" style=\"white-space:pre-wrap\"></p><p>Consulte os logs em %LOCALAPPDATA%\\com.whacri.glpi\\logs.</p></main>';document.getElementById('startup-error').textContent={value};"
  );
  let _ = window.eval(&script);
  let _ = window.show();
  let _ = window.set_focus();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|app, _, _| {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
      }
    }))
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      app.manage(Mutex::new(ServiceProcesses::default()));
      let app_handle = app.handle().clone();
      let window = app
        .get_webview_window("main")
        .ok_or("A janela principal nao foi criada.")?;

      thread::spawn(move || match start_services(&app_handle) {
        Ok(url) => match tauri::Url::parse(&url) {
          Ok(url) => {
            update_startup_ui(
              &app_handle,
              "Tudo pronto!",
              "Abrindo o painel do WHACRI.",
              100,
            );
            thread::sleep(Duration::from_millis(350));
            if let Err(error) = window.navigate(url) {
              show_startup_error(&window, &format!("Falha ao abrir o aplicativo: {error}"));
            } else {
              let _ = window.show();
              let _ = window.set_focus();
            }
          }
          Err(error) => show_startup_error(&window, &format!("Endereco local invalido: {error}")),
        },
        Err(error) => {
          if let Ok(data_dir) = app_handle.path().app_local_data_dir() {
            startup_log(&data_dir.join("logs").join("startup.log"), &format!("ERRO: {error}"));
          }
          let state = app_handle.state::<Mutex<ServiceProcesses>>();
          stop_services(&state);
          show_startup_error(&window, &error);
        }
      });
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application");

  app.run(|app_handle, event| {
    if matches!(event, tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }) {
      let state = app_handle.state::<Mutex<ServiceProcesses>>();
      stop_services(&state);
    }
  });
}
