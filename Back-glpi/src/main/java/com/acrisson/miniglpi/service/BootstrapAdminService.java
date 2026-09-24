package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.BootstrapAdminRequest;
import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Service
public class BootstrapAdminService {
    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    private final byte[] expectedInternalKey;

    public BootstrapAdminService(
            UsuarioRepository usuarioRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.workflow.internal-key}") String internalKey
    ) {
        this.usuarioRepository = usuarioRepository;
        this.passwordEncoder = passwordEncoder;
        if (internalKey == null || internalKey.length() < 32) {
            throw new IllegalStateException("WORKFLOW_INTERNAL_KEY deve possuir pelo menos 32 caracteres.");
        }
        this.expectedInternalKey = internalKey.getBytes(StandardCharsets.UTF_8);
    }

    public boolean isBootstrapRequired(String providedKey) {
        assertInternalKey(providedKey);
        return usuarioRepository.count() == 0;
    }

    @Transactional
    public synchronized Usuario createFirstAdmin(BootstrapAdminRequest request, String providedKey) {
        assertInternalKey(providedKey);
        if (usuarioRepository.count() != 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "O administrador inicial ja foi criado.");
        }

        String email = request.email().trim().toLowerCase();
        return usuarioRepository.save(Usuario.builder()
                .nome("Administrador")
                .email(email)
                .senha(passwordEncoder.encode(request.senha()))
                .ativo(true)
                .cargo("Administrador")
                .role(Role.ADMIN)
                .build());
    }

    private void assertInternalKey(String providedKey) {
        byte[] candidate = providedKey == null
                ? new byte[0]
                : providedKey.getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expectedInternalKey, candidate)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chave de instalacao invalida.");
        }
    }
}
