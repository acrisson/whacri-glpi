package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.LoginRequest;
import com.acrisson.miniglpi.dto.LoginResponse;
import com.acrisson.miniglpi.dto.BootstrapAdminRequest;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import com.acrisson.miniglpi.service.BootstrapAdminService;
import lombok.RequiredArgsConstructor;
import jakarta.validation.Valid;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {
    private final AuthenticationManager authenticationManager;
    private final UsuarioRepository usuarioRepository;
    private final BootstrapAdminService bootstrapAdminService;

    @PostMapping("/login")
    public LoginResponse login(
            @Valid @RequestBody LoginRequest request,
            @RequestHeader("X-WHACRI-Tenant") String tenantSlug
    ) {
        String email = request.email().trim().toLowerCase();
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(tenantSlug.trim().toLowerCase() + "|" + email, request.senha())
        );
        var usuario = usuarioRepository.findByEmpresaSlugIgnoreCaseAndEmail(tenantSlug.trim(), email).orElseThrow();
        return new LoginResponse("Login realizado com sucesso", email, usuario);
    }

    @GetMapping("/me")
    public Object currentUser(Authentication authentication) {
        String email = authentication.getName().trim().toLowerCase();
        return usuarioRepository.findByEmpresaIdAndEmail(com.acrisson.miniglpi.tenant.TenantContext.requireId(), email).orElseThrow();
    }

    @GetMapping("/bootstrap/status")
    public Map<String, Boolean> bootstrapStatus(
            @RequestHeader(value = "X-Workflow-Internal-Key", required = false) String internalKey
    ) {
        return Map.of("required", bootstrapAdminService.isBootstrapRequired(internalKey));
    }

    @PostMapping("/bootstrap")
    public Map<String, Object> bootstrap(
            @Valid @RequestBody BootstrapAdminRequest request,
            @RequestHeader(value = "X-Workflow-Internal-Key", required = false) String internalKey
    ) {
        var usuario = bootstrapAdminService.createFirstAdmin(request, internalKey);
        return Map.of(
                "success", true,
                "email", usuario.getEmail(),
                "role", usuario.getRole().name()
        );
    }
}
