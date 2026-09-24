

# WHACRI — interface e servidor Node

Guia completo: [Executar pelo VS Code](docs/EXECUTAR_NO_VSCODE.md).

Com a API configurada e iniciada, use `npm ci` e `npm run dev`. Abra `http://127.0.0.1:3000/login`.

Novos acessos: `/cadastro`, `/ambientes`, `/seguranca`, `/plataforma` e `/planos`. O provisionamento por chave permanece em `/dev/empresas`.

Verificação: `npm run lint`, `npm test`, `npm run build`. O script `scripts/verify-saas.mjs` exige a instância isolada de teste e os dados fictícios descritos no relatório do backend; não o execute contra sua base real.

O cadastro público exige configuração de email na API. Não há integração de pagamento ativa.
