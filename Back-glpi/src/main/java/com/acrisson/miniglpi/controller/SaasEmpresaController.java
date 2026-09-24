package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.config.WorkflowDataInitializer;
import com.acrisson.miniglpi.dto.SaasEmpresaRequest;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;

@RestController
@RequestMapping("/public/saas/empresas")
@RequiredArgsConstructor
public class SaasEmpresaController {
    private final EmpresaOmnichannelRepository empresaRepository;
    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    private final WorkflowDataInitializer workflowDataInitializer;
    private final com.acrisson.miniglpi.tenant.TenantDatabases databases;
    private final com.acrisson.miniglpi.tenant.TenantDatabaseProvisioner provisioner;
    private final org.springframework.transaction.PlatformTransactionManager transactions;

    @Value("${app.saas.provisioning-key:}")
    private String provisioningKey;

    @GetMapping("/{slug}")
    public Map<String, Object> obter(@PathVariable String slug) {
        EmpresaOmnichannel empresa = empresaRepository.findBySlugIgnoreCase(slug)
                .filter(EmpresaOmnichannel::isAtiva)
                .orElseThrow(() -> new com.acrisson.miniglpi.exception.ResourceNotFoundException("Empresa não encontrada"));
        return Map.of("id", empresa.getId(), "nome", empresa.getNome(), "slug", empresa.getSlug(), "ativa", empresa.isAtiva());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> criar(
            @Valid @RequestBody SaasEmpresaRequest request,
            @RequestHeader("X-WHACRI-Provisioning-Key") String providedKey
    ) {
        validateProvisioningKey(providedKey);
        var transaction = new org.springframework.transaction.support.TransactionTemplate(transactions);
        if (!databases.enabled()) return transaction.execute(status -> createRows(request));
        var result = new java.util.concurrent.atomic.AtomicReference<Map<String,Object>>();
        provisioner.create(request.slug().trim().toLowerCase(java.util.Locale.ROOT),
            () -> result.set(transaction.execute(status -> createRows(request))));
        return result.get();
    }

    private Map<String,Object> createRows(SaasEmpresaRequest request) {
        com.acrisson.miniglpi.service.UsuarioService.validarSenha(request.senha());
        String slug = request.slug().trim().toLowerCase();
        if (!slug.matches("[a-z0-9][a-z0-9-]{1,99}")) throw new IllegalArgumentException("Use um identificador como nome-da-empresa");
        if (empresaRepository.findBySlugIgnoreCase(slug).isPresent()) throw new IllegalArgumentException("Este endereço já está em uso");
        EmpresaOmnichannel empresa = empresaRepository.save(EmpresaOmnichannel.builder()
                .nome(request.empresaNome().trim()).slug(slug).ativa(true).build());
        Usuario admin = usuarioRepository.save(Usuario.builder()
                .empresa(empresa)
                .nome(request.administradorNome().trim())
                .email(request.administradorEmail().trim().toLowerCase())
                .senha(passwordEncoder.encode(request.senha()))
                .cargo("Administrador")
                .role(Role.ADMIN)
                .ativo(true)
                .build());
        workflowDataInitializer.seedWorkflowSolicitacaoComputador(empresa);
        return Map.of(
                "empresa", Map.of("id", empresa.getId(), "nome", empresa.getNome(), "slug", empresa.getSlug()),
                "administrador", Map.of("id", admin.getId(), "nome", admin.getNome(), "email", admin.getEmail()),
                "url", "https://whacri.com/" + slug
        );
    }

    private void validateProvisioningKey(String providedKey) {
        if (provisioningKey == null || provisioningKey.length() < 32) throw new IllegalStateException("SAAS_PROVISIONING_KEY não configurada");
        if (!MessageDigest.isEqual(provisioningKey.getBytes(StandardCharsets.UTF_8), providedKey.getBytes(StandardCharsets.UTF_8))) {
            throw new org.springframework.security.access.AccessDeniedException("Chave de provisionamento inválida");
        }
    }
}
