package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.AtualizarChamadoConteudoRequest;
import com.acrisson.miniglpi.model.Chamado;
import com.acrisson.miniglpi.model.ChamadoComentario;
import com.acrisson.miniglpi.model.StatusChamado;
import com.acrisson.miniglpi.service.ChamadoService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/chamados")
@RequiredArgsConstructor
public class ChamadoController {
    private final ChamadoService service;
    private final com.acrisson.miniglpi.repository.UsuarioRepository usuarios;
    private final com.acrisson.miniglpi.service.TicketAssignmentService assignments;
    private final com.acrisson.miniglpi.repository.ChamadoAtribuicaoRepository assignmentHistory;
    private final com.acrisson.miniglpi.service.AtendimentoService atendimento;
    private com.acrisson.miniglpi.model.Usuario currentUser() {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        return usuarios.findByEmpresaIdAndEmail(com.acrisson.miniglpi.tenant.TenantContext.requireId(), auth.getName()).orElseThrow();
    }
    private boolean staff() { return currentUser().getRole() != com.acrisson.miniglpi.model.Role.USUARIO; }
    private boolean visible(Chamado chamado) {
        return staff() || (chamado.getUsuarioSolicitante() != null && currentUser().getId().equals(chamado.getUsuarioSolicitante().getId()));
    }
    private Chamado accessible(Long id) {
        Chamado item = service.buscar(id);
        if (!visible(item)) throw new com.acrisson.miniglpi.exception.ResourceNotFoundException("Chamado não encontrado");
        return item;
    }
    @PostMapping public Chamado criar(@RequestBody Chamado item) {
        if (item.getTecnicoResponsavel()!=null) throw new org.springframework.security.access.AccessDeniedException("Use a operação de atribuição após criar o chamado.");
        if (!staff()) {
            item.setUsuarioSolicitante(currentUser());
            item.setTecnicoResponsavel(null);
            item.setStatus(StatusChamado.ABERTO);
        }
        item.setComentarios(new java.util.ArrayList<>());
        Chamado salvo = service.criar(item);
        RealtimeWebSocket.publish("chamados", "created");
        return salvo;
    }
    @GetMapping public List<Chamado> listar() { return service.listar().stream().filter(this::visible).toList(); }
    @GetMapping("/{id}") public Chamado buscar(@PathVariable Long id) { return accessible(id); }

    public record AssignmentRequest(@jakarta.validation.constraints.Positive Long technicianId) {}
    @PatchMapping("/{id}/assignment") public Chamado assign(@PathVariable Long id, @Valid @RequestBody AssignmentRequest body) {
        Chamado updated = assignments.assign(id, body.technicianId(), false);
        RealtimeWebSocket.publish("chamados", "assignment"); return updated;
    }
    @PostMapping("/{id}/claim") public Chamado claim(@PathVariable Long id) {
        Chamado updated = assignments.assign(id, null, true);
        RealtimeWebSocket.publish("chamados", "assignment"); return updated;
    }
    @GetMapping("/technicians") public Object technicians(@RequestParam(defaultValue="") String search, @RequestParam(defaultValue="0") int page) {
        if (search.length()>100) throw new IllegalArgumentException("Pesquisa muito longa.");
        return assignments.technicians(search,page);
    }
    @GetMapping("/{id}/assignments") public Object assignments(@PathVariable Long id, @RequestParam(defaultValue="0") int page) {
        accessible(id);
        return assignmentHistory.findByEmpresaIdAndChamadoIdOrderByOccurredAtDescIdDesc(
            com.acrisson.miniglpi.tenant.TenantContext.requireId(),id,org.springframework.data.domain.PageRequest.of(Math.max(0,page),20));
    }
    @GetMapping("/assignment-summary") public Object assignmentSummary() {
        var actor = currentUser();
        var active = service.listar().stream().filter(ticket -> actor.getRole()!=com.acrisson.miniglpi.model.Role.USUARIO ||
            ticket.getUsuarioSolicitante()!=null && actor.getId().equals(ticket.getUsuarioSolicitante().getId()))
            .filter(com.acrisson.miniglpi.service.TicketAssignmentService::active).toList();
        return java.util.Map.of("unassigned",active.stream().filter(t -> t.getTecnicoResponsavel()==null).count(),
            "mine",active.stream().filter(t -> t.getTecnicoResponsavel()!=null && actor.getId().equals(t.getTecnicoResponsavel().getId())).count());
    }
    @PostMapping("/{id}/escalate") public Chamado escalate(@PathVariable Long id, @Valid @RequestBody com.acrisson.miniglpi.dto.AtendimentoDtos.MudancaNivelRequest body) {
        Chamado updated=atendimento.escalonar(id,body); RealtimeWebSocket.publish("chamados","escalation"); return updated;
    }
    @PostMapping("/{id}/return-level") public Chamado returnLevel(@PathVariable Long id, @Valid @RequestBody com.acrisson.miniglpi.dto.AtendimentoDtos.MudancaNivelRequest body) {
        Chamado updated=atendimento.retornar(id,body); RealtimeWebSocket.publish("chamados","return-level"); return updated;
    }
    @GetMapping("/{id}/service-history") public Object serviceHistory(@PathVariable Long id,@RequestParam(defaultValue="0") int page) {
        accessible(id); return atendimento.historico(id,page);
    }
    @GetMapping("/queue-summary") public Object queueSummary() { return atendimento.resumo(); }
    @PatchMapping("/{id}")
    public Chamado atualizarConteudo(
            @PathVariable Long id,
            @Valid @RequestBody AtualizarChamadoConteudoRequest request,
            Authentication authentication
    ) {
        boolean administrador = authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
        Chamado atualizado = service.atualizarConteudo(
                id,
                request.titulo(),
                request.descricao(),
                authentication.getName(),
                administrador
        );
        RealtimeWebSocket.publish("chamados", "updated");
        return atualizado;
    }
    @PatchMapping("/{id}/status") public Chamado status(@PathVariable Long id, @RequestParam StatusChamado status) {
        if (!staff()) throw new org.springframework.security.access.AccessDeniedException("Somente a equipe pode alterar o status");
        Chamado atualizado = service.alterarStatus(id, status);
        RealtimeWebSocket.publish("chamados", "status");
        return atualizado;
    }
    @PostMapping("/{id}/comentarios") public Chamado comentar(@PathVariable Long id, @RequestBody ChamadoComentario comentario) {
        accessible(id);
        comentario.setAutorNome(currentUser().getNome());
        comentario.setAutorRole(currentUser().getRole().name());
        Chamado atualizado = service.adicionarComentario(id, comentario);
        RealtimeWebSocket.publish("chamados", "comment");
        return atualizado;
    }
    @DeleteMapping("/{id}") public void deletar(@PathVariable Long id) {
        if (currentUser().getRole() != com.acrisson.miniglpi.model.Role.ADMIN) throw new org.springframework.security.access.AccessDeniedException("Somente o administrador pode excluir chamados");
        service.deletar(id);
        RealtimeWebSocket.publish("chamados", "deleted");
    }
}
