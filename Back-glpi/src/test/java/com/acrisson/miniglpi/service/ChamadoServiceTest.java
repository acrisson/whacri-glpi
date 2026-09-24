package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Chamado;
import com.acrisson.miniglpi.model.Prioridade;
import com.acrisson.miniglpi.model.StatusChamado;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import com.acrisson.miniglpi.repository.ChamadoComentarioRepository;
import com.acrisson.miniglpi.repository.ChamadoRepository;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ChamadoServiceTest {
    @Mock
    private ChamadoRepository repository;
    @Mock
    private ChamadoComentarioRepository comentarioRepository;
    @Mock
    private UsuarioRepository usuarioRepository;
    @Mock
    private com.acrisson.miniglpi.repository.AtendimentoHistoricoRepository atendimentoHistorico;
    private ChamadoService service;
    private EmpresaOmnichannel empresa;

    @BeforeEach
    void setUp() {
        empresa = EmpresaOmnichannel.builder().id(1L).nome("Empresa Teste").slug("empresa-teste").ativa(true).build();
        TenantContext.set(empresa);
        service = new ChamadoService(repository, comentarioRepository, usuarioRepository, atendimentoHistorico);
        org.mockito.Mockito.lenient().when(repository.lockTicket(11L,1L)).thenReturn(Optional.of(11L));
    }

    @AfterEach
    void tearDown() { TenantContext.clear(); }

    @Test
    void solicitanteEditaSomenteTituloEDescricao() {
        Usuario solicitante = Usuario.builder().id(7L).email("pessoa@empresa.com").build();
        Chamado chamado = Chamado.builder()
                .id(11L)
                .titulo("Titulo anterior")
                .descricao("Descricao anterior")
                .prioridade(Prioridade.ALTA)
                .status(StatusChamado.EM_ATENDIMENTO)
                .usuarioSolicitante(solicitante)
                .anexos(new ArrayList<>())
                .comentarios(new ArrayList<>())
                .empresa(empresa)
                .build();
        when(repository.findById(11L)).thenReturn(Optional.of(chamado));
        when(repository.save(chamado)).thenReturn(chamado);

        Chamado atualizado = service.atualizarConteudo(
                11L,
                "  Titulo corrigido  ",
                "  Descricao corrigida  ",
                "PESSOA@EMPRESA.COM",
                false
        );

        assertEquals("Titulo corrigido", atualizado.getTitulo());
        assertEquals("Descricao corrigida", atualizado.getDescricao());
        assertEquals(Prioridade.ALTA, atualizado.getPrioridade());
        assertEquals(StatusChamado.EM_ATENDIMENTO, atualizado.getStatus());
        assertSame(solicitante, atualizado.getUsuarioSolicitante());
        assertSame(chamado.getAnexos(), atualizado.getAnexos());
        assertSame(chamado.getComentarios(), atualizado.getComentarios());
        verify(repository).save(chamado);
    }

    @Test
    void outroUsuarioNaoPodeEditarChamado() {
        Chamado chamado = Chamado.builder()
                .id(11L)
                .titulo("Titulo")
                .usuarioSolicitante(Usuario.builder().email("dono@empresa.com").build())
                .empresa(empresa)
                .build();
        when(repository.findById(11L)).thenReturn(Optional.of(chamado));

        assertThrows(
                AccessDeniedException.class,
                () -> service.atualizarConteudo(11L, "Alterado", "Texto", "outro@empresa.com", false)
        );
        verify(repository, never()).save(chamado);
    }

    @Test
    void administradorPodeCorrigirChamado() {
        Chamado chamado = Chamado.builder()
                .id(11L)
                .titulo("Titulo")
                .usuarioSolicitante(Usuario.builder().email("dono@empresa.com").build())
                .empresa(empresa)
                .build();
        when(repository.findById(11L)).thenReturn(Optional.of(chamado));
        when(repository.save(chamado)).thenReturn(chamado);

        Chamado atualizado = service.atualizarConteudo(
                11L,
                "Correcao administrativa",
                "Descricao",
                "admin@empresa.com",
                true
        );

        assertEquals("Correcao administrativa", atualizado.getTitulo());
        verify(repository).save(chamado);
    }
}
