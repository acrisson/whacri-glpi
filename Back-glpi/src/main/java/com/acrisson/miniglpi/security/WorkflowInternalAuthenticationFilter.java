package com.acrisson.miniglpi.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

@Component
public class WorkflowInternalAuthenticationFilter extends OncePerRequestFilter {
    private final byte[] expectedKey;

    public WorkflowInternalAuthenticationFilter(@Value("${app.workflow.internal-key}") String internalKey) {
        if (internalKey == null || internalKey.length() < 32) {
            throw new IllegalStateException("WORKFLOW_INTERNAL_KEY deve possuir pelo menos 32 caracteres.");
        }
        this.expectedKey = internalKey.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().equals("/internal/workflows/store");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        byte[] providedKey = request.getHeader("X-Workflow-Internal-Key") == null
                ? new byte[0]
                : request.getHeader("X-Workflow-Internal-Key").getBytes(StandardCharsets.UTF_8);
        if (MessageDigest.isEqual(expectedKey, providedKey)) {
            var authority = new SimpleGrantedAuthority("ROLE_SYSTEM");
            var authentication = new UsernamePasswordAuthenticationToken("workflow-service", null, List.of(authority));
            SecurityContextHolder.getContext().setAuthentication(authentication);
        }
        chain.doFilter(request, response);
    }
}
