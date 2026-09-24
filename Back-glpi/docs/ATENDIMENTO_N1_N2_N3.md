# Atendimento N1, N2 e N3

## Conceitos

- **Nível de suporte:** complexidade e responsabilidade atuais do chamado; não representa o cargo do usuário.
- **Fila:** visão server-side dos chamados por nível, responsável, status ou criticidade.
- **Atribuição:** definição inicial de técnico responsável.
- **Transferência:** troca de técnico no mesmo nível.
- **Escalonamento:** avanço de um nível por complexidade.
- **Retorno:** devolução controlada ao nível imediatamente anterior.
- **Histórico:** registro imutável das operações de atendimento.

## Regras de negócio

- RN-ATD-001 — Todo chamado possui um nível de atendimento.
- RN-ATD-002 — Novos chamados entram em N1.
- RN-ATD-003 — Escalonamento e retorno exigem motivo.
- RN-ATD-004 — Somente usuários com a permissão correspondente podem mudar o nível.
- RN-ATD-005 — N3 não pode ser escalonado e N1 não pode ser retornado.
- RN-ATD-006 — Transferência não altera o nível.
- RN-ATD-007 — Criação, atribuição, transferência e mudança de nível geram histórico.
- RN-ATD-008 — Transições e destinos são validados no backend.
- RN-ATD-009 — Escalonamentos e retornos ocorrem somente entre níveis adjacentes.
- RN-ATD-010 — Chamados resolvidos ou fechados devem ser reabertos antes de mudar nível ou responsável.

## Concorrência e compatibilidade

As operações bloqueiam a linha do chamado dentro da transação e a entidade possui versão otimista. A migration é aditiva, preenche chamados anteriores com N1 e não remove dados. `tecnico_responsavel_id` e o histórico de atribuições existentes são reutilizados.

## Evoluções previstas

Equipes e políticas de SLA não existiam no domínio anterior. Devem ser adicionadas como entidades configuráveis, sem valores fixos no código, e relacionadas a nível, prioridade e calendário de atendimento.
