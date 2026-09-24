# WHACRI GLPI em rede local

O WHACRI possui dois instaladores diferentes:

- **Whacri-GLPI-Servidor**: deve ser instalado somente no computador principal. Inclui PostgreSQL, backend Spring Boot, Java, Node.js e frontend.
- **Whacri-GLPI-Cliente**: deve ser instalado nos computadores dos usuarios. E leve, nao cria banco e acessa os dados do Servidor pela rede local.

Todos os usuarios conectados ao mesmo Servidor enxergam a mesma base. O primeiro administrador e criado apenas no Servidor; depois, esse administrador cadastra os demais usuarios e define seus perfis no painel.

## 1. Gerar os dois instaladores

No computador de desenvolvimento, abra o PowerShell:

```powershell
cd C:\Users\Acrisson\mini-glpi-FontEnd
npm install
npm run installers
```

O comando valida o TypeScript, gera primeiro o Cliente e depois gera o Servidor já contendo o pacote de atualização do Cliente. Os arquivos finais ficam em:

```text
C:\Users\Acrisson\mini-glpi-FontEnd\release
```

## 2. Instalar o Servidor principal

1. Escolha um computador Windows 10/11 de 64 bits que permaneça ligado durante o uso do sistema.
2. Instale `Whacri-GLPI-Servidor_..._x64-setup.exe` somente nele.
3. Configure a conexão desse computador como rede **Privada** no Windows.
4. Abra o PowerShell como Administrador e execute o arquivo `Configurar-Rede-Servidor.ps1` copiado para a pasta `release`:

```powershell
powershell -ExecutionPolicy Bypass -File .\Configurar-Rede-Servidor.ps1
```

Esse script libera somente a porta TCP fixa `55123` e somente no perfil de rede Privada. PostgreSQL (`55432`) e Spring Boot continuam acessíveis apenas internamente no computador Servidor.

5. Abra o WHACRI Servidor e aguarde a inicialização.
6. No primeiro acesso, crie a conta administradora. A senha deve possuir pelo menos oito caracteres.
7. Dentro do painel, o administrador pode abrir o botão de engrenagem no canto superior e consultar o endereço para os Clientes, por exemplo `http://192.168.1.10:55123`.

O WHACRI Servidor precisa permanecer aberto. Se ele for fechado ou o computador for desligado, os Clientes perdem temporariamente o acesso, mas nenhum dado é apagado.

## 3. Instalar os computadores Cliente

1. Copie `Whacri-GLPI-Cliente_..._x64-setup.exe` para cada computador de usuario.
2. Instale e abra **WHACRI Cliente**.
3. No primeiro acesso, informe somente o IP ou nome do Servidor, por exemplo `192.168.1.10` ou `SERVIDOR-TI`. A porta `55123` e preenchida automaticamente.
4. O Cliente testa a conexão, salva o endereço e abre o login central.
5. Cada pessoa entra com o usuario criado pelo administrador. Nenhum banco PostgreSQL é criado no computador Cliente.

Para evitar que o endereço mude, recomenda-se reservar o IP do Servidor no roteador/DHCP ou usar um nome de computador estável.

## 4. Como publicar alterações e atualizações

Existem dois tipos de atualização:

### Alteração no frontend ou backend

1. Faça a alteração no código e execute os testes.
2. Aumente a versão do Servidor em `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml`.
3. Execute:

```powershell
npm run installer:server
```

4. Feche o WHACRI no computador Servidor e instale a nova versão do Servidor sobre a anterior.
5. Abra novamente o Servidor.

Os Clientes passam a receber o frontend e o backend novos diretamente do Servidor. Não é necessário reinstalar o Cliente quando somente as telas ou regras do sistema mudarem.

### Alteração no aplicativo Tauri Cliente

1. Aumente a versão em `src-tauri-client/tauri.conf.json` e `src-tauri-client/Cargo.toml`.
2. Aumente também a versão do Servidor se houver uma nova publicação do Servidor.
3. Execute:

```powershell
npm run installers
```

4. Instale somente o novo `Whacri-GLPI-Servidor` no computador principal.

O instalador do Cliente e seu hash SHA-256 ficam incorporados ao Servidor. Na próxima abertura, cada Cliente consulta o Servidor. Quando encontra uma versão mais nova, mostra **Baixar e instalar atualização**, baixa o EXE pela rede, confere o hash e só então abre o instalador.

## 5. Banco, backup e pgAdmin

Os dados centrais permanecem em:

```text
%LOCALAPPDATA%\com.whacri.glpi\postgresql\data
```

Os logs do Servidor ficam em:

```text
%LOCALAPPDATA%\com.whacri.glpi\logs
```

Para acessar pelo pgAdmin no próprio Servidor:

```text
Host: 127.0.0.1
Porta: 55432
Banco: evehx_db
Usuario: postgres
```

A senha fica em `%LOCALAPPDATA%\com.whacri.glpi\config\database.secret`. O WHACRI Servidor precisa estar aberto para a conexão local funcionar.

Para backup manual, feche o Servidor e copie a pasta completa `%LOCALAPPDATA%\com.whacri.glpi`. Guarde a cópia em local seguro. Nunca distribua essa pasta junto com o instalador.

## 6. Segurança e distribuição comercial

- Distribua o Servidor somente para o responsável pela infraestrutura.
- Distribua o Cliente para os usuarios finais.
- Não exponha a porta `55123` diretamente na internet; ela foi preparada para rede local/VPN.
- Use certificado de assinatura de código nos EXEs antes da distribuição comercial. Sem assinatura, o Windows SmartScreen pode mostrar aviso e o Smart App Control pode bloquear totalmente o arquivo.
- Em uma evolução futura, o Servidor pode ser executado como serviço do Windows para iniciar antes do login do operador.

### Assinar automaticamente os instaladores

Instale um certificado de **Code Signing** com chave privada no repositório de certificados do Windows. Antes da compilação, informe o thumbprint:

```powershell
$env:WHACRI_CERT_THUMBPRINT = 'THUMBPRINT_DO_CERTIFICADO'
$env:WHACRI_REQUIRE_SIGNING = 'true'
npm run installers
```

O pipeline usa `signtool.exe`, SHA-256 e carimbo de tempo, assina primeiro o Cliente, incorpora essa cópia assinada ao Servidor e assina o Servidor no final. Com `WHACRI_REQUIRE_SIGNING=true`, a publicação falha se o certificado não estiver disponível, evitando distribuir acidentalmente um EXE sem assinatura.

Não use certificado autoassinado em clientes externos. Para distribuição comercial, adquira um certificado de assinatura de código reconhecido pelo Windows. Em uma rede corporativa gerenciada, a equipe de TI também pode usar uma autoridade certificadora interna e distribuir a confiança por política de grupo.
