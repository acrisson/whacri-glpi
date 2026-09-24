package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.WorkflowActionRequest;
import com.acrisson.miniglpi.dto.WorkflowStartRequest;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import com.acrisson.miniglpi.service.WorkflowService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Objects;

@RestController
@RequestMapping("/workflows")
@RequiredArgsConstructor
public class WorkflowController {
    private final WorkflowService service;
    private final UsuarioRepository usuarioRepository;
    private final com.acrisson.miniglpi.service.WorkflowEmailService workflowEmailService;

    @GetMapping("/users")
    public List<com.acrisson.miniglpi.dto.WorkflowUsuarioResponse> listarUsuarios() {
        return usuarioRepository.findAllByEmpresaIdOrderByNomeAsc(
                        com.acrisson.miniglpi.tenant.TenantContext.requireId()).stream()
                .filter(usuario -> usuario.getAtivo() == null || usuario.getAtivo())
                .map(com.acrisson.miniglpi.dto.WorkflowUsuarioResponse::from)
                .toList();
    }

    @PostMapping("/definitions")
    public WorkflowDefinition criarDefinicao(@RequestBody Map<String, Object> request) {
        assertAdmin();
        WorkflowDefinition salvo = service.criarConfiguravel(request);
        RealtimeWebSocket.publish("workflows", "definition-created");
        return salvo;
    }

    @GetMapping("/definitions")
    public List<WorkflowDefinition> listarDefinicoes() {
        return service.listar();
    }

    @GetMapping("/definitions/{id}")
    public WorkflowDefinition buscarDefinicao(@PathVariable Long id) {
        return service.buscar(id);
    }

    @PutMapping("/definitions/{id}")
    public WorkflowDefinition atualizarDefinicao(@PathVariable Long id, @RequestBody WorkflowDefinition definition) {
        assertAdmin();
        WorkflowDefinition atualizado = service.atualizar(id, definition);
        RealtimeWebSocket.publish("workflows", "definition-updated");
        return atualizado;
    }

    @DeleteMapping("/definitions/{id}")
    public void deletarDefinicao(@PathVariable Long id) {
        assertAdmin();
        service.deletar(id);
        RealtimeWebSocket.publish("workflows", "definition-deleted");
    }

    @PostMapping("/instances")
    public WorkflowInstance iniciar(@RequestBody WorkflowStartRequest request) {
        request = new WorkflowStartRequest(request.definitionId(), request.definitionKey(), currentUser().getId(), request.titulo(), request.businessKey(), request.formData());
        WorkflowInstance instance = service.iniciar(request);
        RealtimeWebSocket.publish("workflows", "instance-created");
        return instance;
    }

    @GetMapping("/instances")
    public List<WorkflowInstance> listarInstancias(
            @RequestParam(required = false) WorkflowInstanceStatus status,
            @RequestParam(required = false) Long solicitanteId,
            Authentication authentication
    ) {
        return service.listarInstanciasParaUsuario(status, solicitanteId, usuarioAtual(authentication));
    }

    @GetMapping("/instances/{id}")
    public WorkflowInstance buscarInstancia(@PathVariable Long id) {
        assertVisible(id);
        return service.buscarInstancia(id);
    }

    @GetMapping("/instances/{id}/tasks")
    public List<WorkflowTask> listarTarefasDaInstancia(@PathVariable Long id) {
        assertVisible(id);
        return service.listarTarefasDaInstancia(id);
    }

    @GetMapping("/instances/{id}/history")
    public List<WorkflowHistory> listarHistorico(@PathVariable Long id) {
        assertVisible(id);
        return service.listarHistorico(id);
    }

    @GetMapping("/tasks")
    public List<WorkflowTask> listarTarefas(
            @RequestParam(required = false) WorkflowTaskStatus status,
            @RequestParam(required = false) Long assignedUserId,
            @RequestParam(required = false) String assignedRole,
            Authentication authentication
    ) {
        return service.listarTarefasParaUsuario(status, assignedUserId, assignedRole, usuarioAtual(authentication));
    }

    @GetMapping("/sectors")
    public List<String> listarSetores() {
        List<String> setoresUsuarios = usuarioRepository.findAllByEmpresaIdOrderByNomeAsc(com.acrisson.miniglpi.tenant.TenantContext.requireId()).stream()
                .map(Usuario::getCargo)
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .toList();
        List<String> setoresFluxos = service.listar().stream()
                .flatMap(definition -> definition.getSteps().stream())
                .map(step -> step.getResponsavelValor() != null ? step.getResponsavelValor() : step.getNome())
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .toList();

        return java.util.stream.Stream.concat(setoresUsuarios.stream(), setoresFluxos.stream())
                .distinct()
                .sorted(String::compareToIgnoreCase)
                .toList();
    }

    @PostMapping("/tasks/{id}/actions")
    public WorkflowInstance executarAcao(@PathVariable Long id, @RequestBody WorkflowActionRequest request) {
        request = new WorkflowActionRequest(request.action(), currentUser().getId(), request.comment(), request.attachmentName(), request.attachmentData(), request.formData());
        WorkflowInstance instance = service.executarAcao(id, request);
        RealtimeWebSocket.publish("workflows", "task-action");
        return instance;
    }

    @PostMapping("/email-test")
    public Map<String, String> testarEmail(@RequestParam(required = false) String to) {
        assertAdmin();
        workflowEmailService.enviarEmailTeste(to);
        return Map.of("message", "Teste de e-mail solicitado. Verifique o log do backend e a caixa de entrada.");
    }

    private Usuario currentUser() { return usuarioAtual(org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication()); }
    private void assertAdmin() {
        if (currentUser() == null || currentUser().getRole() != Role.ADMIN) throw new org.springframework.security.access.AccessDeniedException("Somente administradores podem alterar a definição do processo");
    }
    private void assertVisible(Long id) {
        boolean visible = service.listarInstanciasParaUsuario(null, null, currentUser()).stream().anyMatch(item -> item.getId().equals(id));
        if (!visible) throw new com.acrisson.miniglpi.exception.ResourceNotFoundException("Processo não encontrado");
    }
    private Usuario usuarioAtual(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return null;
        }

        return usuarioRepository.findByEmpresaIdAndEmail(
                com.acrisson.miniglpi.tenant.TenantContext.requireId(),
                authentication.getName()
        ).orElse(null);
    }
}
