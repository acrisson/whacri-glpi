package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.tenant.TenantContext;
import org.junit.jupiter.api.AfterEach;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UsuarioServiceTest {
    @Mock
    private UsuarioRepository repository;
    @Mock
    private PasswordEncoder passwordEncoder;
    private UsuarioService service;
    private EmpresaOmnichannel empresa;

    @BeforeEach
    void setUp() {
        empresa = EmpresaOmnichannel.builder().id(1L).nome("Empresa Teste").slug("empresa-teste").ativa(true).build();
        TenantContext.set(empresa);
        service = new UsuarioService(repository, passwordEncoder);
    }

    @AfterEach
    void tearDown() { TenantContext.clear(); }

    @Test
    void criaUsuarioNormalizandoEmailEProtegendoSenha() {
        Usuario usuario = Usuario.builder()
                .nome("  Maria Silva  ")
                .email("  MARIA@EXAMPLE.COM ")
                .senha("segredo123")
                .build();
        when(repository.findByEmpresaIdAndEmail(1L, "maria@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("segredo123")).thenReturn("hash");
        when(repository.save(usuario)).thenAnswer(invocation -> invocation.getArgument(0));

        Usuario salvo = service.criar(usuario);

        assertEquals("Maria Silva", salvo.getNome());
        assertEquals("maria@example.com", salvo.getEmail());
        assertEquals("hash", salvo.getSenha());
        assertEquals(Role.USUARIO, salvo.getRole());
        assertTrue(salvo.getAtivo());
    }

    @Test
    void rejeitaEmailDuplicado() {
        Usuario novo = Usuario.builder().nome("Maria").email("maria@example.com").senha("segredo123").build();
        when(repository.findByEmpresaIdAndEmail(1L, "maria@example.com")).thenReturn(Optional.of(
                Usuario.builder().id(1L).nome("Existente").email("maria@example.com").senha("hash").role(Role.USUARIO).build()
        ));

        IllegalArgumentException exception = assertThrows(IllegalArgumentException.class, () -> service.criar(novo));

        assertEquals("Já existe um usuário com este e-mail", exception.getMessage());
        verify(repository, never()).save(any());
    }

    @Test
    void rejeitaSenhaCurtaNaAlteracao() {
        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> service.atualizarSenha(1L, "123")
        );

        assertEquals("A senha deve ter pelo menos 8 caracteres e no máximo 72 bytes", exception.getMessage());
        verifyNoInteractions(repository, passwordEncoder);
    }
}
