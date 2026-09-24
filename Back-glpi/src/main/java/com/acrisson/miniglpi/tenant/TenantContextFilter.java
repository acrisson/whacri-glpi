package com.acrisson.miniglpi.tenant;

import com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

@Component
@RequiredArgsConstructor
public class TenantContextFilter extends OncePerRequestFilter {
    private final EmpresaOmnichannelRepository empresaRepository;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        TenantContext.clear();
        String headerSlug = normalize(request.getHeader("X-WHACRI-Tenant"));
        if (request.getHeader("X-WHACRI-Tenant") != null && headerSlug == null) {
            response.sendError(400, "Empresa inválida");
            return;
        }
        String authenticatedSlug = slugFromBasicAuth(request.getHeader("Authorization"));
        if (headerSlug != null && authenticatedSlug != null && !headerSlug.equals(authenticatedSlug)) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType("application/json");
            response.getWriter().write("{\"status\":403,\"error\":\"Empresa divergente\",\"message\":\"A empresa da URL não corresponde à empresa autenticada\"}");
            return;
        }

        String slug = headerSlug != null ? headerSlug : authenticatedSlug;
        try {
            if (slug != null) {
                empresaRepository.findBySlugIgnoreCase(slug)
                        .filter(EmpresaOmnichannel::isAtiva)
                        .ifPresent(TenantContext::set);
            }
            filterChain.doFilter(request, response);
        } finally {
            TenantContext.clear();
        }
    }

    private String slugFromBasicAuth(String authorization) {
        try {
            if (authorization == null || !authorization.startsWith("Basic ")) return null;
            String decoded = new String(Base64.getDecoder().decode(authorization.substring(6)), StandardCharsets.UTF_8);
            String username = decoded.substring(0, decoded.indexOf(':'));
            int separator = username.indexOf('|');
            return separator > 0 ? normalize(username.substring(0, separator)) : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String normalize(String value) {
        if (value == null || value.isBlank()) return null;
        String slug = value.trim().toLowerCase();
        return slug.matches("[a-z0-9][a-z0-9-]{0,99}") ? slug : null;
    }
}
