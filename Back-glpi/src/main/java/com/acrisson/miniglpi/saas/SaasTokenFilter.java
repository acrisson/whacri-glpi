package com.acrisson.miniglpi.saas;

import com.acrisson.miniglpi.security.TenantUser;
import com.acrisson.miniglpi.tenant.TenantContext;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class SaasTokenFilter extends OncePerRequestFilter {
  private final ObjectProvider<SaasService> service;

  public SaasTokenFilter(ObjectProvider<SaasService> service) {
    this.service = service;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String authorization = request.getHeader("Authorization");
    if (authorization == null || !authorization.startsWith("Bearer ")) {
      chain.doFilter(request, response);
      return;
    }
    AccessSession s;
    try {
      s = service.getObject().authenticate(authorization.substring(7));
    } catch (org.springframework.security.core.AuthenticationException ex) {
      error(response, 401, "Sua sessão expirou. Entre novamente.");
      return;
    }
    Membership m = s.getMembership();
    String requested = request.getHeader("X-WHACRI-Tenant");
    if (m == null) {
      String path = request.getRequestURI();
      if (!(path.startsWith("/saas/") || path.startsWith("/platform/"))) {
        error(response, 403, "Escolha um ambiente autorizado.");
        return;
      }
      TenantContext.clear();
      String role = s.getAccount().isPlatformAdmin() ? "ROLE_PLATFORM_SUPER_ADMIN" : "ROLE_ACCOUNT";
      SecurityContextHolder.getContext()
          .setAuthentication(
              UsernamePasswordAuthenticationToken.authenticated(
                  s.getAccount().getEmail(), null, List.of(new SimpleGrantedAuthority(role))));
    } else {
      var company = m.getUsuario().getEmpresa();
      if (requested != null
          && !requested.isBlank()
          && !requested.equalsIgnoreCase(company.getSlug())) {
        error(response, 403, "Ambiente não autorizado.");
        return;
      }
      TenantContext.set(company);
      var user = new TenantUser(m.getUsuario());
      SecurityContextHolder.getContext()
          .setAuthentication(
              UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
    }
    request.setAttribute("saas.session", s);
    ((org.springframework.security.authentication.AbstractAuthenticationToken)
            SecurityContextHolder.getContext().getAuthentication())
        .setDetails(s.getId());
    try {
      chain.doFilter(request, response);
    } finally {
      TenantContext.clear();
    }
  }

  private void error(HttpServletResponse r, int status, String message) throws IOException {
    r.setStatus(status);
    r.setCharacterEncoding("UTF-8");
    r.setContentType("application/json");
    r.getWriter().write("{\"message\":\"" + message + "\"}");
  }
}
