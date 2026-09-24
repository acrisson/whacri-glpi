package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.WorkflowActionRequest;
import com.acrisson.miniglpi.dto.WorkflowStartRequest;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import com.acrisson.miniglpi.tenant.TenantContext;

@Service
@RequiredArgsConstructor
public class WorkflowService extends CrudService<WorkflowDefinition> {
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};
    private static final Pattern CONDITION_PATTERN = Pattern.compile("^([A-Za-z0-9_.-]+)\\s*(==|!=)\\s*(.+)$");

    private final WorkflowDefinitionRepository definitionRepository;
    private final WorkflowStepRepository stepRepository;
    private final WorkflowTransitionRepository transitionRepository;
    private final WorkflowInstanceRepository instanceRepository;
    private final WorkflowTaskRepository taskRepository;
    private final WorkflowHistoryRepository historyRepository;
    private final UsuarioRepository usuarioRepository;
    private final WorkflowEmailService workflowEmailService;
    private final ObjectMapper objectMapper;

    @Override
    protected com.acrisson.miniglpi.repository.TenantRepository<WorkflowDefinition> repository() {
        return definitionRepository;
    }

    @Override
    @Transactional
    public WorkflowDefinition criar(WorkflowDefinition definition) {
        com.acrisson.miniglpi.security.TenantRelations.rejectSuppliedId(definition);
        validarIdentificadoresFilhos(definition, null);
        applyTenant(definition);
        normalizarDefinicao(definition);
        return definitionRepository.save(definition);
    }

    @Transactional
    public WorkflowDefinition criarConfiguravel(Map<String, Object> payload) {
        String nome = trimToNull(asString(firstNonNull(payload.get("nome"), payload.get("name"))));
        if (nome == null) {
            nome = "Novo fluxo";
        }

        String chave = gerarChave(nome);
        int versao = 1;
        while (definitionRepository.existsByEmpresaIdAndChaveAndVersao(TenantContext.requireId(), chave, versao)) {
            versao++;
        }

        WorkflowDefinition definition = WorkflowDefinition.builder()
                .chave(chave)
                .nome(nome)
                .descricao(trimToNull(asString(firstNonNull(payload.get("descricao"), payload.get("description")))))
                .versao(versao)
                .ativo(true)
                .steps(new ArrayList<>())
                .transitions(new ArrayList<>())
                .build();

        List<String> stepLines = extrairLinhasEtapas(payload);
        for (int index = 0; index < stepLines.size(); index++) {
            WorkflowStep step = criarEtapaDaLinha(definition, stepLines.get(index), index);
            definition.getSteps().add(step);
        }

        for (int index = 0; index < definition.getSteps().size() - 1; index++) {
            WorkflowTransition transition = WorkflowTransition.builder()
                    .definition(definition)
                    .fromStep(definition.getSteps().get(index))
                    .toStep(definition.getSteps().get(index + 1))
                    .acao("CONCLUIR")
                    .nome("Concluir etapa")
                    .ordem(index + 1)
                    .build();
            definition.getTransitions().add(transition);
        }

        return criar(definition);
    }

    @Override
    @Transactional
    public WorkflowDefinition atualizar(Long id, WorkflowDefinition definition) {
        buscar(id);
        validarIdentificadoresFilhos(definition, id);
        definition.setId(id);
        applyTenant(definition);
        normalizarDefinicao(definition);
        return definitionRepository.save(definition);
    }

    private void validarIdentificadoresFilhos(WorkflowDefinition definition, Long ownerId) {
        for (WorkflowStep step : definition.getSteps() == null ? List.<WorkflowStep>of() : definition.getSteps()) {
            if (step.getId() == null) continue;
            if (ownerId == null) throw new com.acrisson.miniglpi.exception.BusinessException("Uma nova etapa não deve informar ID");
            WorkflowStep persisted = stepRepository.findById(step.getId()).orElseThrow(() -> new com.acrisson.miniglpi.exception.BusinessException("Etapa inválida"));
            if (!ownerId.equals(persisted.getDefinition().getId())) throw new org.springframework.security.access.AccessDeniedException("Etapa de outro workflow");
        }
        for (WorkflowTransition transition : definition.getTransitions() == null ? List.<WorkflowTransition>of() : definition.getTransitions()) {
            if (transition.getId() == null) continue;
            if (ownerId == null) throw new com.acrisson.miniglpi.exception.BusinessException("Uma nova transição não deve informar ID");
            WorkflowTransition persisted = transitionRepository.findById(transition.getId()).orElseThrow(() -> new com.acrisson.miniglpi.exception.BusinessException("Transição inválida"));
            if (!ownerId.equals(persisted.getDefinition().getId())) throw new org.springframework.security.access.AccessDeniedException("Transição de outro workflow");
        }
    }

    public List<WorkflowInstance> listarInstancias(WorkflowInstanceStatus status, Long solicitanteId) {
        Long empresaId = TenantContext.requireId();
        List<WorkflowInstance> result;
        if (status != null) {
            result = instanceRepository.findByStatus(status);
        } else if (solicitanteId != null) {
            result = instanceRepository.findBySolicitanteId(solicitanteId);
        } else {
            result = instanceRepository.findAll();
        }
        return result.stream().filter(item -> item.getDefinition() != null && item.getDefinition().getEmpresa() != null)
                .filter(item -> empresaId.equals(item.getDefinition().getEmpresa().getId())).toList();
    }

    public List<WorkflowInstance> listarInstanciasParaUsuario(WorkflowInstanceStatus status, Long solicitanteId, Usuario usuario) {
        List<WorkflowInstance> instances = listarInstancias(status, solicitanteId);
        if (isAdmin(usuario)) {
            return instances;
        }

        Set<Long> visibleIds = new HashSet<>();
        for (WorkflowTask task : listarTarefas(null, null, null)) {
            if (podeVerTarefa(usuario, task)) {
                visibleIds.add(task.getInstance().getId());
            }
        }

        return instances.stream()
                .filter(instance -> visibleIds.contains(instance.getId()) || isSolicitante(usuario, instance))
                .toList();
    }

    public WorkflowInstance buscarInstancia(Long id) {
        WorkflowInstance instance = instanceRepository.findById(id)
                .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Instancia de workflow nao encontrada"));
        if (instance.getDefinition() == null || instance.getDefinition().getEmpresa() == null
                || !TenantContext.requireId().equals(instance.getDefinition().getEmpresa().getId())) {
            throw new com.acrisson.miniglpi.exception.ResourceNotFoundException("Instancia de workflow nao encontrada");
        }
        return instance;
    }

    public List<WorkflowTask> listarTarefas(WorkflowTaskStatus status, Long assignedUserId, String assignedRole) {
        List<WorkflowTask> result;
        if (assignedUserId != null) {
            WorkflowTaskStatus filtroStatus = status != null ? status : WorkflowTaskStatus.EM_ANDAMENTO;
            result = taskRepository.findByAssignedUserIdAndStatus(assignedUserId, filtroStatus);
        } else if (assignedRole != null && !assignedRole.trim().isBlank()) {
            WorkflowTaskStatus filtroStatus = status != null ? status : WorkflowTaskStatus.EM_ANDAMENTO;
            result = taskRepository.findByAssignedRoleAndStatus(assignedRole.trim().toUpperCase(), filtroStatus);
        } else if (status != null) {
            result = taskRepository.findByStatus(status);
        } else {
            result = taskRepository.findAll();
        }
        Long empresaId = TenantContext.requireId();
        return result.stream().filter(task -> task.getInstance() != null && task.getInstance().getDefinition() != null
                        && task.getInstance().getDefinition().getEmpresa() != null)
                .filter(task -> empresaId.equals(task.getInstance().getDefinition().getEmpresa().getId())).toList();
    }

    public List<WorkflowTask> listarTarefasParaUsuario(WorkflowTaskStatus status, Long assignedUserId, String assignedRole, Usuario usuario) {
        List<WorkflowTask> tasks = listarTarefas(status, assignedUserId, assignedRole);
        if (isAdmin(usuario)) {
            return tasks;
        }

        return tasks.stream()
                .filter(task -> podeVerTarefa(usuario, task))
                .toList();
    }

    public List<WorkflowTask> listarTarefasDaInstancia(Long instanceId) {
        buscarInstancia(instanceId);
        return taskRepository.findByInstanceIdOrderByCreatedAtDesc(instanceId);
    }

    public List<WorkflowHistory> listarHistorico(Long instanceId) {
        buscarInstancia(instanceId);
        return historyRepository.findByInstanceIdOrderByCreatedAtAsc(instanceId);
    }

    @Transactional
    public WorkflowInstance iniciar(WorkflowStartRequest request) {
        WorkflowDefinition definition = carregarDefinicao(request);
        validarDefinicaoAtiva(definition);

        Map<String, Object> formData = new LinkedHashMap<>();
        if (request.formData() != null) {
            formData.putAll(request.formData());
        }

        WorkflowStep initialStep = buscarEtapaInicial(definition);
        Usuario solicitante = buscarUsuarioOpcional(request.requesterId());

        WorkflowInstance instance = WorkflowInstance.builder()
                .definition(definition)
                .currentStep(initialStep)
                .solicitante(solicitante)
                .titulo(tituloInicial(request, definition))
                .businessKey(trimToNull(request.businessKey()))
                .status(WorkflowInstanceStatus.EM_ANDAMENTO)
                .formDataJson(toJson(formData))
                .startedAt(LocalDateTime.now())
                .build();

        instance = instanceRepository.save(instance);
        Map<String, Object> stepStatuses = criarMapaStatusEtapas(definition, initialStep, null);
        formData.put("stepStatuses", stepStatuses);
        adicionarHistoricoFormData(formData, "Processo criado", "Solicitante", comentarioInicial(request, initialStep), null, null, null);
        instance.setFormDataJson(toJson(formData));
        instance = instanceRepository.save(instance);
        registrarHistorico(instance, null, null, "INICIAR", null, initialStep, comentarioInicial(request, initialStep), null, null);

        if (initialStep.getTipo() == WorkflowStepType.INICIO) {
            avancarEtapaInicial(instance, initialStep, formData);
        } else if (initialStep.getTipo() == WorkflowStepType.FIM) {
            concluirInstancia(instance, "INICIAR");
        } else {
            criarTarefa(instance, initialStep, formData);
        }

        return buscarInstancia(instance.getId());
    }

    @Transactional
    public WorkflowInstance executarAcao(Long taskId, WorkflowActionRequest request) {
        String acao = normalizarAcao(request.action());
        WorkflowTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Tarefa de workflow nao encontrada"));
        buscarInstancia(task.getInstance().getId());

        if (task.getStatus() != WorkflowTaskStatus.PENDENTE && task.getStatus() != WorkflowTaskStatus.EM_ANDAMENTO) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Tarefa ja foi concluida ou cancelada");
        }

        WorkflowInstance instance = task.getInstance();
        if (instance.getStatus() != WorkflowInstanceStatus.EM_ANDAMENTO) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Workflow nao esta em andamento");
        }
        if (instance.getCurrentStep() == null || !Objects.equals(instance.getCurrentStep().getId(), task.getStep().getId())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Tarefa nao pertence a etapa atual do workflow");
        }

        Map<String, Object> formData = fromJson(instance.getFormDataJson());
        if (request.formData() != null) {
            formData.putAll(request.formData());
        }

        Usuario actor = buscarUsuarioOpcional(request.actorId());
        if (actor == null || !podeVerTarefa(actor, task)) throw new org.springframework.security.access.AccessDeniedException("Você não é responsável por esta tarefa");
        if (request.attachmentData() != null && !request.attachmentData().isBlank()) {
            String data = request.attachmentData();
            int separator = data.indexOf(';');
            String mime = data.startsWith("data:") && separator > 5 ? data.substring(5, separator) : "application/octet-stream";
            com.acrisson.miniglpi.security.AttachmentPolicy.validate(com.acrisson.miniglpi.model.ChamadoAnexo.builder().nomeArquivo(request.attachmentName()).tipoConteudo(mime).dados(data).build());
        }

        if ("CANCELAR".equals(acao)) {
            concluirTarefaComAcao(task, actor, request, WorkflowTaskStatus.CANCELADO, acao);
            instance.setStatus(WorkflowInstanceStatus.CANCELADA);
            instance.setFinishedAt(LocalDateTime.now());
            atualizarFormDataAposAcao(instance, formData, task, actor, acao, null, request);
            instanceRepository.save(instance);
            return buscarInstancia(instance.getId());
        }

        if ("REPROVAR".equals(acao)) {
            concluirTarefaComAcao(task, actor, request, WorkflowTaskStatus.REPROVADO, acao);
            instance.setStatus(WorkflowInstanceStatus.REPROVADO);
            instance.setFinishedAt(LocalDateTime.now());
            atualizarFormDataAposAcao(instance, formData, task, actor, acao, null, request);
            instanceRepository.save(instance);
            return buscarInstancia(instance.getId());
        }

        if ("DEVOLVER".equals(acao)) {
            task.setStatus(WorkflowTaskStatus.PENDENTE);
            task.setComentario(trimToNull(request.comment()));
            taskRepository.save(task);
            atualizarFormDataAposAcao(instance, formData, task, actor, acao, task.getStep(), request);
            instanceRepository.save(instance);
            return buscarInstancia(instance.getId());
        }

        Optional<WorkflowTransition> transitionOptional = buscarTransicao(instance.getDefinition(), task.getStep(), acao, formData);
        task.setStatus(WorkflowTaskStatus.CONCLUIDO);
        task.setAcaoExecutada(acao);
        task.setComentario(trimToNull(request.comment()));
        task.setCompletedBy(actor);
        task.setCompletedAt(LocalDateTime.now());
        taskRepository.save(task);

        WorkflowStep fromStep = task.getStep();
        if (transitionOptional.isEmpty()) {
            Optional<WorkflowStep> nextByOrder = proximaEtapaPorOrdem(instance.getDefinition(), fromStep);
            if (nextByOrder.isEmpty()) {
                atualizarFormDataAposAcao(instance, formData, task, actor, acao, null, request);
                concluirInstancia(instance, acao);
                return buscarInstancia(instance.getId());
            }

            throw new IllegalArgumentException("Acao nao permitida para a etapa atual: " + acao);
        }

        WorkflowTransition transition = transitionOptional.get();
        WorkflowStep toStep = transition.getToStep();

        instance.setCurrentStep(toStep);
        atualizarFormDataAposAcao(instance, formData, task, actor, acao, toStep, request);
        instanceRepository.save(instance);

        if (toStep.getTipo() == WorkflowStepType.FIM) {
            concluirInstancia(instance, acao);
        } else {
            criarTarefa(instance, toStep, formData);
        }

        return buscarInstancia(instance.getId());
    }

    private List<String> extrairLinhasEtapas(Map<String, Object> payload) {
        Object stepsValue = firstNonNull(payload.get("steps"), payload.get("etapas"));
        List<String> lines = new ArrayList<>();

        if (stepsValue instanceof Collection<?> collection) {
            for (Object item : collection) {
                String line = asString(item);
                if (!isBlank(line)) {
                    lines.add(line.trim());
                }
            }
        } else if (stepsValue != null) {
            for (String line : asString(stepsValue).split("\\R")) {
                if (!isBlank(line)) {
                    lines.add(line.trim());
                }
            }
        }

        if (lines.isEmpty()) {
            lines.add("TI | TI | 24");
            lines.add("Financeiro | Financeiro | 24");
            lines.add("Compras | Compras | 24");
            lines.add("RH | RH | 24");
        }

        return lines;
    }

    private WorkflowStep criarEtapaDaLinha(WorkflowDefinition definition, String line, int index) {
        String[] parts = line.split("\\|");
        String nome = parts.length > 0 ? trimToNull(parts[0]) : null;
        String responsavel = parts.length > 1 ? trimToNull(parts[1]) : nome;
        Integer prazoHoras = parts.length > 2 ? parseInteger(parts[2]).orElse(24) : 24;

        if (nome == null) {
            nome = "Etapa " + (index + 1);
        }
        if (responsavel == null) {
            responsavel = nome;
        }

        return WorkflowStep.builder()
                .definition(definition)
                .chave(gerarChave(nome) + "_" + (index + 1))
                .nome(nome)
                .tipo(WorkflowStepType.TAREFA)
                .responsavelTipo(WorkflowAssigneeType.GRUPO)
                .responsavelValor(responsavel)
                .prazoHoras(prazoHoras)
                .ordem(index + 1)
                .build();
    }

    private Map<String, Object> criarMapaStatusEtapas(WorkflowDefinition definition, WorkflowStep currentStep, WorkflowStep completedStep) {
        Map<String, Object> statuses = new LinkedHashMap<>();
        List<WorkflowStep> steps = definition.getSteps() != null ? definition.getSteps() : List.of();

        for (int index = 0; index < steps.size(); index++) {
            WorkflowStep step = steps.get(index);
            String status = "AGUARDANDO";
            if (completedStep != null && Objects.equals(step.getId(), completedStep.getId())) {
                status = "CONCLUIDO";
            }
            if (currentStep != null && Objects.equals(step.getId(), currentStep.getId())) {
                status = "EM_ANDAMENTO";
            }
            statuses.put(getStepStatusKey(step, index), status);
        }

        return statuses;
    }

    @SuppressWarnings("unchecked")
    private void atualizarFormDataAposAcao(
            WorkflowInstance instance,
            Map<String, Object> formData,
            WorkflowTask task,
            Usuario actor,
            String acao,
            WorkflowStep nextStep,
            WorkflowActionRequest request
    ) {
        Map<String, Object> statuses = formData.get("stepStatuses") instanceof Map<?, ?> existing
                ? new LinkedHashMap<>((Map<String, Object>) existing)
                : criarMapaStatusEtapas(instance.getDefinition(), instance.getCurrentStep(), null);
        int currentIndex = indexOfStep(instance.getDefinition(), task.getStep());
        statuses.put(getStepStatusKey(task.getStep(), currentIndex), statusParaAcao(acao));

        if (nextStep != null && !"DEVOLVER".equals(acao)) {
            int nextIndex = indexOfStep(instance.getDefinition(), nextStep);
            statuses.put(getStepStatusKey(nextStep, nextIndex), "EM_ANDAMENTO");
        }

        formData.put("stepStatuses", statuses);
        adicionarHistoricoFormData(
                formData,
                acao,
                task.getStep() != null ? task.getStep().getNome() : null,
                request.comment(),
                request.attachmentName(),
                request.attachmentData(),
                actor
        );
        instance.setFormDataJson(toJson(formData));
        registrarHistorico(instance, task, actor, acao, task.getStep(), nextStep, request.comment(), request.attachmentName(), request.attachmentData());
    }

    @SuppressWarnings("unchecked")
    private void adicionarHistoricoFormData(
            Map<String, Object> formData,
            String action,
            String step,
            String comment,
            String attachmentName,
            String attachmentData,
            Usuario actor
    ) {
        List<Object> history = formData.get("history") instanceof List<?> existing
                ? new ArrayList<>(existing)
                : new ArrayList<>();
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("action", action);
        item.put("step", step);
        item.put("comment", trimToNull(comment));
        item.put("attachmentName", trimToNull(attachmentName));
        item.put("attachmentData", trimToNull(attachmentData));
        item.put("at", LocalDateTime.now().toString());
        item.put("actor", actor != null ? actor.getEmail() : null);
        history.add(item);
        formData.put("history", history);
    }

    private void concluirTarefaComAcao(WorkflowTask task, Usuario actor, WorkflowActionRequest request, WorkflowTaskStatus status, String acao) {
        task.setStatus(status);
        task.setAcaoExecutada(acao);
        task.setComentario(trimToNull(request.comment()));
        task.setCompletedBy(actor);
        task.setCompletedAt(LocalDateTime.now());
        taskRepository.save(task);
    }

    private String statusParaAcao(String acao) {
        return switch (acao) {
            case "CANCELAR" -> "CANCELADO";
            case "REPROVAR" -> "REPROVADO";
            case "DEVOLVER" -> "PENDENTE";
            default -> "CONCLUIDO";
        };
    }

    private Optional<WorkflowStep> proximaEtapaPorOrdem(WorkflowDefinition definition, WorkflowStep currentStep) {
        if (definition == null || currentStep == null || definition.getSteps() == null) {
            return Optional.empty();
        }

        return definition.getSteps().stream()
                .filter(step -> step.getOrdem() != null && currentStep.getOrdem() != null && step.getOrdem() > currentStep.getOrdem())
                .min(Comparator.comparing(WorkflowStep::getOrdem));
    }

    private boolean podeVerTarefa(Usuario usuario, WorkflowTask task) {
        if (usuario == null || task == null) {
            return false;
        }
        if (isAdmin(usuario)) {
            return true;
        }
        if (task.getAssignedUser() != null && Objects.equals(task.getAssignedUser().getId(), usuario.getId())) {
            return true;
        }

        String setorUsuario = normalizarTexto(usuario.getCargo());
        String grupo = normalizarTexto(firstNonBlank(task.getAssignedGroup(), task.getAssignedRole(), task.getStep() != null ? task.getStep().getResponsavelValor() : null));
        return !setorUsuario.isBlank() && !grupo.isBlank() && (setorUsuario.equals(grupo) || setorUsuario.contains(grupo) || grupo.contains(setorUsuario));
    }

    private boolean isSolicitante(Usuario usuario, WorkflowInstance instance) {
        return usuario != null
                && instance != null
                && instance.getSolicitante() != null
                && Objects.equals(usuario.getId(), instance.getSolicitante().getId());
    }

    private boolean isAdmin(Usuario usuario) {
        return usuario != null && usuario.getRole() == Role.ADMIN;
    }

    private String getStepStatusKey(WorkflowStep step, int fallbackIndex) {
        long id = step != null && step.getId() != null ? step.getId() : fallbackIndex + 1L;
        int ordem = step != null && step.getOrdem() != null ? step.getOrdem() : fallbackIndex + 1;
        return "step_" + id + "_" + ordem;
    }

    private int indexOfStep(WorkflowDefinition definition, WorkflowStep target) {
        List<WorkflowStep> steps = definition.getSteps() != null ? definition.getSteps() : List.of();
        for (int index = 0; index < steps.size(); index++) {
            if (target != null && Objects.equals(steps.get(index).getId(), target.getId())) {
                return index;
            }
        }
        return 0;
    }

    private String comentarioInicial(WorkflowStartRequest request, WorkflowStep initialStep) {
        Object descricao = request.formData() != null ? request.formData().get("descricao") : null;
        String comment = trimToNull(asString(descricao));
        return comment != null ? comment : "Enviado para " + (initialStep != null ? firstNonBlank(initialStep.getResponsavelValor(), initialStep.getNome()) : "primeiro setor");
    }

    private String gerarChave(String value) {
        String normalized = Normalizer.normalize(String.valueOf(value == null ? "workflow" : value), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replaceAll("[^A-Za-z0-9]+", "_")
                .replaceAll("^_+|_+$", "")
                .toUpperCase(Locale.ROOT);
        return normalized.isBlank() ? "WORKFLOW" : normalized;
    }

    private String normalizarTexto(Object value) {
        return Normalizer.normalize(String.valueOf(value == null ? "" : value), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .trim()
                .toLowerCase(Locale.ROOT);
    }

    private Object firstNonNull(Object... values) {
        for (Object value : values) {
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            if (!isBlank(value)) {
                return value.trim();
            }
        }
        return "";
    }

    private String asString(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private Optional<Integer> parseInteger(Object value) {
        try {
            return Optional.of(Integer.parseInt(String.valueOf(value).trim()));
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    private void normalizarDefinicao(WorkflowDefinition definition) {
        if (isBlank(definition.getChave())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Chave do workflow e obrigatoria");
        }
        if (isBlank(definition.getNome())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Nome do workflow e obrigatorio");
        }

        definition.setChave(definition.getChave().trim().toUpperCase());
        definition.setNome(definition.getNome().trim());
        if (definition.getVersao() == null || definition.getVersao() <= 0) {
            definition.setVersao(1);
        }
        if (definition.getAtivo() == null) {
            definition.setAtivo(true);
        }
        if (definition.getSteps() == null) {
            definition.setSteps(new ArrayList<>());
        }
        if (definition.getTransitions() == null) {
            definition.setTransitions(new ArrayList<>());
        }
        if (definition.getSteps().isEmpty()) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Workflow precisa de pelo menos uma etapa");
        }

        Map<String, WorkflowStep> stepsByKey = new HashMap<>();
        Map<Long, WorkflowStep> stepsById = new HashMap<>();
        for (int i = 0; i < definition.getSteps().size(); i++) {
            WorkflowStep step = definition.getSteps().get(i);
            normalizarEtapa(definition, step, i);

            String key = step.getChave();
            if (stepsByKey.put(key, step) != null) {
                throw new IllegalArgumentException("Etapa duplicada no workflow: " + key);
            }
            if (step.getId() != null) {
                stepsById.put(step.getId(), step);
            }
        }

        for (int i = 0; i < definition.getTransitions().size(); i++) {
            WorkflowTransition transition = definition.getTransitions().get(i);
            normalizarTransicao(definition, transition, stepsByKey, stepsById, i);
        }
    }

    private void normalizarEtapa(WorkflowDefinition definition, WorkflowStep step, int index) {
        if (isBlank(step.getChave())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Chave da etapa e obrigatoria");
        }
        if (isBlank(step.getNome())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Nome da etapa e obrigatorio");
        }

        step.setDefinition(definition);
        step.setChave(step.getChave().trim().toUpperCase());
        step.setNome(step.getNome().trim());
        if (step.getTipo() == null) {
            step.setTipo(WorkflowStepType.TAREFA);
        }
        if (step.getResponsavelTipo() == null) {
            step.setResponsavelTipo(WorkflowAssigneeType.SEM_RESPONSAVEL);
        }
        if (step.getOrdem() == null) {
            step.setOrdem(index);
        }
    }

    private void normalizarTransicao(
            WorkflowDefinition definition,
            WorkflowTransition transition,
            Map<String, WorkflowStep> stepsByKey,
            Map<Long, WorkflowStep> stepsById,
            int index
    ) {
        if (isBlank(transition.getAcao())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Acao da transicao e obrigatoria");
        }

        transition.setDefinition(definition);
        transition.setAcao(normalizarAcao(transition.getAcao()));
        if (isBlank(transition.getNome())) {
            transition.setNome(transition.getAcao());
        } else {
            transition.setNome(transition.getNome().trim());
        }
        if (transition.getOrdem() == null) {
            transition.setOrdem(index);
        }

        transition.setFromStep(resolverEtapa(transition.getFromStep(), stepsByKey, stepsById, "origem"));
        transition.setToStep(resolverEtapa(transition.getToStep(), stepsByKey, stepsById, "destino"));
    }

    private WorkflowStep resolverEtapa(
            WorkflowStep reference,
            Map<String, WorkflowStep> stepsByKey,
            Map<Long, WorkflowStep> stepsById,
            String label
    ) {
        if (reference == null) {
            throw new IllegalArgumentException("Etapa de " + label + " da transicao e obrigatoria");
        }

        if (reference.getId() != null && stepsById.containsKey(reference.getId())) {
            return stepsById.get(reference.getId());
        }

        if (!isBlank(reference.getChave())) {
            WorkflowStep step = stepsByKey.get(reference.getChave().trim().toUpperCase());
            if (step != null) {
                return step;
            }
        }

        if (reference.getId() != null) {
            throw new com.acrisson.miniglpi.exception.BusinessException("A etapa deve pertencer à definição do processo atual");
        }

        throw new IllegalArgumentException("Etapa de " + label + " nao encontrada");
    }

    private WorkflowDefinition carregarDefinicao(WorkflowStartRequest request) {
        if (request.definitionId() != null) {
            WorkflowDefinition definition = definitionRepository.findById(request.definitionId())
                    .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Definicao de workflow nao encontrada"));
            assertTenant(definition);
            return definition;
        }
        if (!isBlank(request.definitionKey())) {
            return definitionRepository.findFirstByEmpresaIdAndChaveAndAtivoTrueOrderByVersaoDesc(
                            TenantContext.requireId(), request.definitionKey().trim().toUpperCase())
                    .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Definicao de workflow ativa nao encontrada"));
        }
        throw new com.acrisson.miniglpi.exception.BusinessException("Informe definitionId ou definitionKey");
    }

    private void validarDefinicaoAtiva(WorkflowDefinition definition) {
        if (!Boolean.TRUE.equals(definition.getAtivo())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Definicao de workflow esta inativa");
        }
    }

    private WorkflowStep buscarEtapaInicial(WorkflowDefinition definition) {
        List<WorkflowStep> steps = stepRepository.findByDefinitionIdOrderByOrdemAsc(definition.getId());
        if (steps.isEmpty()) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Workflow nao possui etapas configuradas");
        }

        return steps.stream()
                .filter(step -> step.getTipo() == WorkflowStepType.INICIO)
                .findFirst()
                .orElse(steps.get(0));
    }

    private void avancarEtapaInicial(WorkflowInstance instance, WorkflowStep initialStep, Map<String, Object> formData) {
        Optional<WorkflowTransition> transition = buscarTransicao(instance.getDefinition(), initialStep, "INICIAR", formData);
        if (transition.isEmpty()) {
            transition = buscarPrimeiraTransicaoPermitida(instance.getDefinition(), initialStep, formData);
        }

        WorkflowTransition initialTransition = transition
                .orElseThrow(() -> new com.acrisson.miniglpi.exception.BusinessException("Etapa inicial nao possui transicao de saida"));
        WorkflowStep toStep = initialTransition.getToStep();

        instance.setCurrentStep(toStep);
        instanceRepository.save(instance);
        registrarHistorico(instance, null, null, initialTransition.getAcao(), initialStep, toStep, "Transicao inicial", null, null);

        if (toStep.getTipo() == WorkflowStepType.FIM) {
            concluirInstancia(instance, initialTransition.getAcao());
        } else {
            criarTarefa(instance, toStep, formData);
        }
    }

    private Optional<WorkflowTransition> buscarTransicao(
            WorkflowDefinition definition,
            WorkflowStep fromStep,
            String acao,
            Map<String, Object> formData
    ) {
        return transitionRepository.findByDefinitionIdAndFromStepIdOrderByOrdemAsc(definition.getId(), fromStep.getId())
                .stream()
                .filter(transition -> transition.getAcao().equalsIgnoreCase(acao))
                .filter(transition -> condicaoAtendida(transition.getCondicao(), formData, acao))
                .findFirst();
    }

    private Optional<WorkflowTransition> buscarPrimeiraTransicaoPermitida(
            WorkflowDefinition definition,
            WorkflowStep fromStep,
            Map<String, Object> formData
    ) {
        return transitionRepository.findByDefinitionIdAndFromStepIdOrderByOrdemAsc(definition.getId(), fromStep.getId())
                .stream()
                .filter(transition -> condicaoAtendida(transition.getCondicao(), formData, transition.getAcao()))
                .findFirst();
    }

    private WorkflowTask criarTarefa(WorkflowInstance instance, WorkflowStep step, Map<String, Object> formData) {
        WorkflowTask task = WorkflowTask.builder()
                .instance(instance)
                .step(step)
                .status(WorkflowTaskStatus.EM_ANDAMENTO)
                .dueAt(calcularPrazo(step))
                .build();

        aplicarResponsavel(task, instance, step, formData);
        WorkflowTask savedTask = taskRepository.save(task);
        workflowEmailService.notificarChegadaDaTarefa(savedTask);
        return savedTask;
    }

    private void aplicarResponsavel(
            WorkflowTask task,
            WorkflowInstance instance,
            WorkflowStep step,
            Map<String, Object> formData
    ) {
        WorkflowAssigneeType type = step.getResponsavelTipo();
        if (type == null || type == WorkflowAssigneeType.SEM_RESPONSAVEL) {
            return;
        }

        switch (type) {
            case SOLICITANTE -> task.setAssignedUser(instance.getSolicitante());
            case USUARIO -> task.setAssignedUser(buscarUsuarioPorValor(step.getResponsavelValor()));
            case ROLE -> task.setAssignedRole(trimToNull(step.getResponsavelValor()) == null
                    ? null
                    : step.getResponsavelValor().trim().toUpperCase());
            case GRUPO -> task.setAssignedGroup(trimToNull(step.getResponsavelValor()));
            case CAMPO_FORMULARIO -> aplicarResponsavelPorCampo(task, formData, step.getResponsavelValor());
            case SEM_RESPONSAVEL -> {
            }
        }
    }

    private void aplicarResponsavelPorCampo(WorkflowTask task, Map<String, Object> formData, String fieldPath) {
        Object value = readPath(formData, fieldPath);
        if (value == null) {
            return;
        }

        Optional<Long> userId = parseLong(value);
        if (userId.isPresent()) {
            task.setAssignedUser(buscarUsuarioOpcional(userId.get()));
        } else {
            task.setAssignedGroup(String.valueOf(value).trim());
        }
    }

    private LocalDateTime calcularPrazo(WorkflowStep step) {
        if (step.getPrazoHoras() == null || step.getPrazoHoras() <= 0) {
            return null;
        }
        return LocalDateTime.now().plusHours(step.getPrazoHoras());
    }

    private void concluirInstancia(WorkflowInstance instance, String acao) {
        if ("CANCELAR".equalsIgnoreCase(acao)) {
            instance.setStatus(WorkflowInstanceStatus.CANCELADA);
        } else {
            instance.setStatus(WorkflowInstanceStatus.CONCLUIDA);
        }
        instance.setFinishedAt(LocalDateTime.now());
        instanceRepository.save(instance);
    }

    private void registrarHistorico(
            WorkflowInstance instance,
            WorkflowTask task,
            Usuario actor,
            String acao,
            WorkflowStep fromStep,
            WorkflowStep toStep,
            String comentario,
            String attachmentName,
            String attachmentData
    ) {
        historyRepository.save(WorkflowHistory.builder()
                .instance(instance)
                .task(task)
                .actor(actor)
                .acao(acao)
                .fromStepKey(fromStep != null ? fromStep.getChave() : null)
                .toStepKey(toStep != null ? toStep.getChave() : null)
                .comentario(trimToNull(comentario))
                .attachmentName(trimToNull(attachmentName))
                .attachmentData(trimToNull(attachmentData))
                .build());
    }

    private boolean condicaoAtendida(String condicao, Map<String, Object> formData, String acao) {
        if (isBlank(condicao)) {
            return true;
        }

        String value = condicao.trim();
        if ("true".equalsIgnoreCase(value) || "sempre".equalsIgnoreCase(value)) {
            return true;
        }
        if ("false".equalsIgnoreCase(value) || "nunca".equalsIgnoreCase(value)) {
            return false;
        }

        Matcher matcher = CONDITION_PATTERN.matcher(value);
        if (!matcher.matches()) {
            throw new IllegalArgumentException("Condicao de workflow invalida: " + condicao);
        }

        String left = matcher.group(1);
        String operator = matcher.group(2);
        String expected = limparLiteral(matcher.group(3));
        Object actual = "action".equalsIgnoreCase(left)
                ? acao
                : readPath(formData, removerPrefixoForm(left));

        boolean matches = Objects.equals(normalizarValor(actual), normalizarValor(expected));
        return "==".equals(operator) ? matches : !matches;
    }

    private String limparLiteral(String value) {
        String trimmed = value.trim();
        if ((trimmed.startsWith("\"") && trimmed.endsWith("\""))
                || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
            return trimmed.substring(1, trimmed.length() - 1);
        }
        return trimmed;
    }

    private String removerPrefixoForm(String fieldPath) {
        if (fieldPath.toLowerCase().startsWith("form.")) {
            return fieldPath.substring("form.".length());
        }
        return fieldPath;
    }

    @SuppressWarnings("unchecked")
    private Object readPath(Map<String, Object> data, String fieldPath) {
        if (data == null || isBlank(fieldPath)) {
            return null;
        }

        Object current = data;
        for (String part : fieldPath.split("\\.")) {
            if (!(current instanceof Map<?, ?> currentMap)) {
                return null;
            }
            current = ((Map<String, Object>) currentMap).get(part);
        }
        return current;
    }

    private String normalizarValor(Object value) {
        if (value == null) {
            return "";
        }
        return String.valueOf(value).trim().toLowerCase();
    }

    private Usuario buscarUsuarioPorValor(String value) {
        return parseLong(value)
                .map(this::buscarUsuarioOpcional)
                .orElse(null);
    }

    private Usuario buscarUsuarioOpcional(Long id) {
        if (id == null) {
            return null;
        }
        Usuario usuario = usuarioRepository.findById(id)
                .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Usuario nao encontrado"));
        if (usuario.getEmpresa() == null || !TenantContext.requireId().equals(usuario.getEmpresa().getId())) {
            throw new com.acrisson.miniglpi.exception.ResourceNotFoundException("Usuario nao encontrado");
        }
        return usuario;
    }

    private Optional<Long> parseLong(Object value) {
        if (value == null) {
            return Optional.empty();
        }
        if (value instanceof Number number) {
            return Optional.of(number.longValue());
        }
        try {
            return Optional.of(Long.parseLong(String.valueOf(value).trim()));
        } catch (NumberFormatException ignored) {
            return Optional.empty();
        }
    }

    private Map<String, Object> fromJson(String value) {
        if (isBlank(value)) {
            return new LinkedHashMap<>();
        }
        try {
            return objectMapper.readValue(value, MAP_TYPE);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Dados do formulario do workflow estao invalidos", e);
        }
    }

    private String toJson(Map<String, Object> value) {
        try {
            return objectMapper.writeValueAsString(value != null ? value : Map.of());
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Nao foi possivel serializar os dados do formulario", e);
        }
    }

    private String tituloInicial(WorkflowStartRequest request, WorkflowDefinition definition) {
        String titulo = trimToNull(request.titulo());
        return titulo != null ? titulo : definition.getNome();
    }

    private String normalizarAcao(String action) {
        if (isBlank(action)) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Acao e obrigatoria");
        }
        return action.trim().toUpperCase();
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isBlank();
    }

    private String trimToNull(String value) {
        if (isBlank(value)) {
            return null;
        }
        return value.trim();
    }
}
