package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.AtendimentoDtos.MudancaNivelRequest;
import com.acrisson.miniglpi.exception.*;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import com.acrisson.miniglpi.tenant.TenantContext;
import java.time.LocalDateTime;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service @RequiredArgsConstructor
public class AtendimentoService {
    private final ChamadoRepository chamados;
    private final UsuarioRepository usuarios;
    private final AtendimentoHistoricoRepository historico;

    private Usuario ator() {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if(auth==null || !auth.isAuthenticated()) throw new AccessDeniedException("Autenticação necessária.");
        return usuarios.findByEmpresaIdAndEmail(TenantContext.requireId(),auth.getName())
            .filter(u -> Boolean.TRUE.equals(u.getAtivo()))
            .orElseThrow(() -> new AccessDeniedException("Usuário indisponível."));
    }

    private void exigir(String permissao, String mensagem) {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if(auth==null || auth.getAuthorities().stream().noneMatch(a -> permissao.equals(a.getAuthority())))
            throw new AccessDeniedException(mensagem);
    }

    private Chamado bloquear(Long id) {
        chamados.lockTicket(id,TenantContext.requireId())
            .orElseThrow(() -> new ResourceNotFoundException("Chamado não encontrado."));
        return chamados.findById(id).orElseThrow(() -> new ResourceNotFoundException("Chamado não encontrado."));
    }

    @Transactional
    public Chamado escalonar(Long id, MudancaNivelRequest request) {
        exigir("ticket.escalate","Você não possui permissão para escalonar este chamado.");
        Chamado chamado=bloquear(id);
        NivelSuporte atual=nivel(chamado), destino=atual.proximo();
        if(destino==null) throw new BusinessException("Não é possível escalonar o chamado porque ele já está no nível N3.");
        return mudarNivel(chamado,destino,request,TipoEventoAtendimento.ESCALONAMENTO);
    }

    @Transactional
    public Chamado retornar(Long id, MudancaNivelRequest request) {
        exigir("ticket.return-level","Você não possui permissão para devolver este chamado ao nível anterior.");
        Chamado chamado=bloquear(id);
        NivelSuporte atual=nivel(chamado), destino=atual.anterior();
        if(destino==null) throw new BusinessException("Não é possível retornar o chamado porque ele já está no nível N1.");
        return mudarNivel(chamado,destino,request,TipoEventoAtendimento.RETORNO);
    }

    private Chamado mudarNivel(Chamado chamado, NivelSuporte destino, MudancaNivelRequest request, TipoEventoAtendimento tipo) {
        if(!TicketAssignmentService.active(chamado)) throw new BusinessException("Reabra o chamado antes de alterar o nível de atendimento.");
        String motivo=request.motivo()==null?"":request.motivo().trim();
        if(motivo.isBlank()) throw new BusinessException("motivo","Informe o motivo do escalonamento.");
        NivelSuporte anterior=nivel(chamado);
        Usuario tecnicoAnterior=chamado.getTecnicoResponsavel();
        Usuario tecnicoNovo=destino(request.tecnicoDestinoId());
        chamado.setNivelSuporte(destino);
        chamado.setTecnicoResponsavel(tecnicoNovo);
        chamado.setDataUltimoAtendimento(LocalDateTime.now());
        chamado.setDataAtribuicao(tecnicoNovo==null?null:LocalDateTime.now());
        if(tipo==TipoEventoAtendimento.ESCALONAMENTO) chamado.setDataEscalonamento(LocalDateTime.now());
        Usuario ator=ator();
        historico.save(evento(chamado,ator,tipo,motivo,request.observacao(),anterior,destino,tecnicoAnterior,tecnicoNovo));
        return chamados.save(chamado);
    }

    private Usuario destino(Long id) {
        if(id==null) return null;
        return usuarios.findById(id)
            .filter(u -> u.getEmpresa()!=null && TenantContext.requireId().equals(u.getEmpresa().getId()))
            .filter(u -> Boolean.TRUE.equals(u.getAtivo()) && u.getRole()==Role.TECNICO)
            .orElseThrow(() -> new ResourceNotFoundException("O técnico selecionado não está disponível."));
    }

    private NivelSuporte nivel(Chamado chamado) {
        return chamado.getNivelSuporte()==null?NivelSuporte.N1:chamado.getNivelSuporte();
    }

    public static AtendimentoHistorico evento(Chamado chamado, Usuario ator, TipoEventoAtendimento tipo, String motivo,
        String observacao, NivelSuporte anterior, NivelSuporte novo, Usuario tecnicoAnterior, Usuario tecnicoNovo) {
        return AtendimentoHistorico.builder().chamado(chamado).empresaId(TenantContext.requireId()).tipo(tipo)
            .autorId(ator.getId()).autorNome(ator.getNome()).motivo(motivo).observacao(limpar(observacao))
            .nivelAnterior(anterior).nivelNovo(novo)
            .tecnicoAnteriorId(tecnicoAnterior==null?null:tecnicoAnterior.getId())
            .tecnicoAnteriorNome(tecnicoAnterior==null?null:tecnicoAnterior.getNome())
            .tecnicoNovoId(tecnicoNovo==null?null:tecnicoNovo.getId())
            .tecnicoNovoNome(tecnicoNovo==null?null:tecnicoNovo.getNome()).build();
    }

    private static String limpar(String value) { return value==null||value.trim().isBlank()?null:value.trim(); }

    @Transactional(readOnly=true)
    public List<AtendimentoHistorico> historico(Long chamadoId,int page) {
        chamados.findByIdAndEmpresaId(chamadoId,TenantContext.requireId())
            .orElseThrow(() -> new ResourceNotFoundException("Chamado não encontrado."));
        return historico.findByEmpresaIdAndChamadoIdOrderByOcorridoEmDescIdDesc(TenantContext.requireId(),chamadoId,PageRequest.of(Math.max(0,page),50));
    }

    @Transactional(readOnly=true)
    public Map<String,Object> resumo() {
        Usuario usuario=ator();
        List<Chamado> lista=chamados.findAllByEmpresaId(TenantContext.requireId());
        List<Chamado> ativos=lista.stream().filter(TicketAssignmentService::active).toList();
        Map<String,Long> niveis=new LinkedHashMap<>();
        for(NivelSuporte n:NivelSuporte.values()) niveis.put(n.name(),ativos.stream().filter(c -> nivel(c)==n).count());
        long semResponsavel=ativos.stream().filter(c -> c.getTecnicoResponsavel()==null).count();
        long meus=ativos.stream().filter(c -> c.getTecnicoResponsavel()!=null && usuario.getId().equals(c.getTecnicoResponsavel().getId())).count();
        long criticos=ativos.stream().filter(c -> c.getPrioridade()==Prioridade.ALTA).count();
        long escalonados=historico.countByEmpresaIdAndTipo(TenantContext.requireId(),TipoEventoAtendimento.ESCALONAMENTO);
        return Map.of("niveis",niveis,"total",ativos.size(),"semResponsavel",semResponsavel,"meus",meus,
            "criticos",criticos,"escalonamentos",escalonados);
    }
}
