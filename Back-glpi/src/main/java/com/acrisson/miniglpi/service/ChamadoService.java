package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Chamado;
import com.acrisson.miniglpi.model.ChamadoComentario;
import com.acrisson.miniglpi.model.StatusChamado;
import com.acrisson.miniglpi.repository.ChamadoComentarioRepository;
import com.acrisson.miniglpi.repository.ChamadoRepository;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class ChamadoService extends CrudService<Chamado> {
    private final ChamadoRepository repository;
    private final ChamadoComentarioRepository comentarioRepository;
    private final UsuarioRepository usuarioRepository;
    private final com.acrisson.miniglpi.repository.AtendimentoHistoricoRepository atendimentoHistorico;
    protected com.acrisson.miniglpi.repository.TenantRepository<Chamado> repository() { return repository; }

    @Override
    public Chamado criar(Chamado chamado) {
        com.acrisson.miniglpi.security.TenantRelations.rejectSuppliedId(chamado);
        applyTenant(chamado);
        chamado.setDataAbertura(LocalDateTime.now());
        if (chamado.getStatus() == null) chamado.setStatus(StatusChamado.ABERTO);
        if (chamado.getNivelSuporte() == null) chamado.setNivelSuporte(com.acrisson.miniglpi.model.NivelSuporte.N1);
        preencherSetorSolicitante(chamado);
        vincularAnexos(chamado);
        vincularComentarios(chamado);
        Chamado salvo=repository.save(chamado);
        var auth=org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if(auth!=null && auth.isAuthenticated()) usuarioRepository.findByEmpresaIdAndEmail(com.acrisson.miniglpi.tenant.TenantContext.requireId(),auth.getName())
            .ifPresent(ator -> atendimentoHistorico.save(com.acrisson.miniglpi.service.AtendimentoService.evento(salvo,ator,
                com.acrisson.miniglpi.model.TipoEventoAtendimento.CRIACAO,"Chamado criado",null,null,salvo.getNivelSuporte(),null,null)));
        return salvo;
    }

    @Transactional
    public Chamado alterarStatus(Long id, StatusChamado status) {
        repository.lockTicket(id, com.acrisson.miniglpi.tenant.TenantContext.requireId()).orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Chamado não encontrado"));
        Chamado chamado = buscar(id);
        chamado.setStatus(status);
        return repository.save(chamado);
    }

    @Transactional
    public Chamado atualizarConteudo(
            Long id,
            String titulo,
            String descricao,
            String emailAutenticado,
            boolean administrador
    ) {
        repository.lockTicket(id, com.acrisson.miniglpi.tenant.TenantContext.requireId()).orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Chamado não encontrado"));
        Chamado chamado = buscar(id);
        String emailSolicitante = chamado.getUsuarioSolicitante() != null
                ? chamado.getUsuarioSolicitante().getEmail()
                : null;
        boolean solicitante = emailAutenticado != null
                && emailSolicitante != null
                && emailSolicitante.equalsIgnoreCase(emailAutenticado.trim());

        if (!administrador && !solicitante) {
            throw new AccessDeniedException("Você só pode editar os chamados que abriu");
        }

        String tituloNormalizado = titulo == null ? "" : titulo.trim();
        String descricaoNormalizada = descricao == null ? "" : descricao.trim();
        if (tituloNormalizado.isBlank()) {
            throw new com.acrisson.miniglpi.exception.BusinessException("titulo", "Título do chamado é obrigatório");
        }
        if (tituloNormalizado.length() > 255) {
            throw new com.acrisson.miniglpi.exception.BusinessException("titulo", "Título deve ter no máximo 255 caracteres");
        }
        if (descricaoNormalizada.length() > 2000) {
            throw new com.acrisson.miniglpi.exception.BusinessException("descricao", "Descrição deve ter no máximo 2000 caracteres");
        }

        chamado.setTitulo(tituloNormalizado);
        chamado.setDescricao(descricaoNormalizada);
        return repository.save(chamado);
    }

    @Override
    public Chamado atualizar(Long id, Chamado chamado) {
        Chamado existente = buscar(id); // Validate entity exists
        chamado.setTecnicoResponsavel(existente.getTecnicoResponsavel());
        chamado.setId(id);
        applyTenant(chamado);
        if (chamado.getUsuarioSolicitante() == null) {
            chamado.setUsuarioSolicitante(existente.getUsuarioSolicitante());
        }
        preencherSetorSolicitante(chamado);
        if (chamado.getComentarios() == null) {
            chamado.setComentarios(existente.getComentarios());
        }
        vincularAnexos(chamado);
        vincularComentarios(chamado);
        return repository.save(chamado);
    }

    @Transactional
    public Chamado adicionarComentario(Long id, ChamadoComentario comentario) {
        com.acrisson.miniglpi.security.TenantRelations.rejectSuppliedId(comentario);
        Chamado chamado = buscar(id);
        String mensagem = comentario.getMensagem() == null ? "" : comentario.getMensagem().trim();

        if (mensagem.isBlank()) {
            throw new com.acrisson.miniglpi.exception.BusinessException("mensagem", "Comentario nao pode ser vazio");
        }
        if (mensagem.length() > 2000) throw new com.acrisson.miniglpi.exception.BusinessException("mensagem", "Comentário deve ter no máximo 2000 caracteres");

        comentario.setMensagem(mensagem);
        comentario.setChamado(chamado);
        if (comentario.getAutorNome() == null || comentario.getAutorNome().trim().isBlank()) {
            comentario.setAutorNome("Usuario");
        }
        if (comentario.getAutorRole() == null || comentario.getAutorRole().trim().isBlank()) {
            comentario.setAutorRole("USUARIO");
        }

        comentarioRepository.save(comentario);
        chamado.setDataUltimoAtendimento(LocalDateTime.now());
        repository.save(chamado);
        return buscar(id);
    }

    private void vincularAnexos(Chamado chamado) {
        if (chamado.getAnexos() == null) {
            return;
        }

        if (chamado.getAnexos().size() > 5) throw new com.acrisson.miniglpi.exception.BusinessException("Envie no máximo 5 anexos por chamado");
        chamado.getAnexos().forEach(anexo -> {
            com.acrisson.miniglpi.security.AttachmentPolicy.validate(anexo);
            anexo.setChamado(chamado);
        });
    }

    private void vincularComentarios(Chamado chamado) {
        if (chamado.getComentarios() == null) {
            return;
        }

        chamado.getComentarios().forEach(comentario -> comentario.setChamado(chamado));
    }

    private void preencherSetorSolicitante(Chamado chamado) {
        chamado.setSetorSolicitante(null);

        Long usuarioId = chamado.getUsuarioSolicitante() != null
                ? chamado.getUsuarioSolicitante().getId()
                : null;

        if (usuarioId == null) {
            return;
        }

        usuarioRepository.findById(usuarioId)
                .map(usuario -> usuario.getCargo())
                .filter(this::isSetorValido)
                .ifPresent(cargo -> chamado.setSetorSolicitante(cargo.trim()));
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isBlank();
    }

    private boolean isSetorValido(String value) {
        if (isBlank(value)) {
            return false;
        }

        String normalized = value.trim().toLowerCase();
        return !normalized.equals("usuario")
                && !normalized.equals("usuÃ¡rio")
                && !normalized.equals("admin")
                && !normalized.equals("administrador")
                && !normalized.equals("tecnico")
                && !normalized.equals("tÃ©cnico")
                && !normalized.equals("financeiro")
                && !normalized.equals("nao informado")
                && !normalized.equals("nÃ£o informado");
    }
}
