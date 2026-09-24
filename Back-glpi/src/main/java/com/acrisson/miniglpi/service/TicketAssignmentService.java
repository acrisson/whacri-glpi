package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import com.acrisson.miniglpi.security.*;
import com.acrisson.miniglpi.tenant.TenantContext;
import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import java.time.Instant;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service @RequiredArgsConstructor
public class TicketAssignmentService {
  private final ChamadoRepository tickets;
  private final UsuarioRepository users;
  private final ChamadoAtribuicaoRepository history;
  private final AuditRepository audit;
  private final AtendimentoHistoricoRepository atendimentoHistory;
  public Usuario actor() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth == null) throw new AccessDeniedException("Autenticação necessária.");
    return users.findByEmpresaIdAndEmail(TenantContext.requireId(), auth.getName())
        .filter(u -> Boolean.TRUE.equals(u.getAtivo()))
        .orElseThrow(() -> new AccessDeniedException("Usuário indisponível."));
  }
  public Chamado lock(Long id) {
    tickets.lockTicket(id, TenantContext.requireId()).orElseThrow(() -> new ResourceNotFoundException("Chamado não encontrado."));
    return tickets.findById(id).orElseThrow(() -> new ResourceNotFoundException("Chamado não encontrado."));
  }
  public static boolean active(Chamado ticket) { return ticket.getStatus()!=StatusChamado.RESOLVIDO && ticket.getStatus()!=StatusChamado.FECHADO; }

  @Transactional
  public Chamado assign(Long id, Long technicianId, boolean claim) {
    Usuario actor = actor();
    if (claim ? actor.getRole()!=Role.TECNICO : actor.getRole()!=Role.ADMIN)
      throw new AccessDeniedException("Você não possui permissão para atribuir este chamado.");
    Chamado ticket = lock(id);
    if (claim && ticket.getTecnicoResponsavel()!=null)
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Este chamado acabou de ser assumido por outro técnico.");
    if (!active(ticket)) throw new ResponseStatusException(HttpStatus.CONFLICT, "Reabra o chamado antes de alterar o responsável.");
    Usuario next = claim ? actor : technicianId == null ? null : users.findById(technicianId)
        .filter(u -> TenantContext.requireId().equals(u.getEmpresa().getId()))
        .filter(u -> Boolean.TRUE.equals(u.getAtivo()) && u.getRole()==Role.TECNICO)
        .orElseThrow(() -> new ResourceNotFoundException("O técnico selecionado não está disponível."));
    Usuario previous = ticket.getTecnicoResponsavel();
    if (Objects.equals(previous==null?null:previous.getId(), next==null?null:next.getId())) return ticket;
    String action = claim ? "TICKET_CLAIMED" : next==null ? "TICKET_UNASSIGNED" : previous==null ? "TICKET_ASSIGNED" : "TICKET_REASSIGNED";
    ticket.setTecnicoResponsavel(next);
    ticket.setDataAtribuicao(next==null?null:java.time.LocalDateTime.now());
    ticket.setDataUltimoAtendimento(java.time.LocalDateTime.now());
    // Assignment and status are independent in the existing workflow.
    var entry = new ChamadoAtribuicao(); entry.setChamado(ticket); entry.setEmpresaId(TenantContext.requireId());
    entry.setAutorId(actor.getId()); entry.setAutorNome(actor.getNome()); entry.setAction(action);
    if (previous!=null) { entry.setAnteriorId(previous.getId()); entry.setAnteriorNome(previous.getNome()); }
    if (next!=null) { entry.setNovoId(next.getId()); entry.setNovoNome(next.getNome()); }
    history.save(entry);
    var type = next==null ? TipoEventoAtendimento.REMOCAO_RESPONSAVEL : previous==null ? TipoEventoAtendimento.ATRIBUICAO : TipoEventoAtendimento.TRANSFERENCIA;
    atendimentoHistory.save(AtendimentoService.evento(ticket,actor,type,
        claim?"Técnico assumiu o chamado":next==null?"Responsável removido":"Transferência de responsável",
        null,ticket.getNivelSuporte(),ticket.getNivelSuporte(),previous,next));
    var event = new AuditEvent(); event.setEmpresaId(TenantContext.requireId()); event.setActor(actor.getId().toString());
    event.setResource("chamados/"+id); event.setAction(action); event.setOccurredAt(Instant.now()); event.setStatus(200); audit.save(event);
    return tickets.save(ticket);
  }

  @Transactional(readOnly=true)
  public List<Map<String,Object>> technicians(String search, int page) {
    if (actor().getRole()==Role.USUARIO) throw new AccessDeniedException("Acesso restrito à equipe.");
    return users.findTechnicians(TenantContext.requireId(), search.trim().toLowerCase(Locale.ROOT), PageRequest.of(Math.max(0,page),20))
        .stream().map(u -> Map.<String,Object>of("id",u.getId(),"nome",u.getNome())).toList();
  }
}
