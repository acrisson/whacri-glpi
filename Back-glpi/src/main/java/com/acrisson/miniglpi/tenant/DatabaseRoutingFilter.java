package com.acrisson.miniglpi.tenant;

import com.acrisson.miniglpi.saas.SaasService;
import com.fasterxml.jackson.databind.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Runs before security and before any EntityManager/transaction is opened. No fallback for a missing tenant. */
@Component
@Order(-110)
public class DatabaseRoutingFilter extends OncePerRequestFilter {
  private final TenantDatabases databases;
  private final ObjectMapper mapper;
  public DatabaseRoutingFilter(TenantDatabases databases, ObjectMapper mapper) { this.databases = databases; this.mapper = mapper; }
  @Override protected boolean shouldNotFilter(HttpServletRequest request) { return !databases.enabled(); }

  @Override protected void doFilterInternal(HttpServletRequest original, HttpServletResponse response, FilterChain chain)
      throws IOException, ServletException {
    HttpServletRequest request = original;
    String path = request.getRequestURI();
    JsonNode body = mapper.createObjectNode();
    if (path.startsWith("/public/saas/accounts/") && "POST".equals(request.getMethod())) {
      byte[] bytes = request.getInputStream().readNBytes(16385);
      if (bytes.length > 16384) { error(response, 413, "Solicitação muito grande."); return; }
      try { body = mapper.readTree(bytes); if (body == null || !body.isObject()) throw new IOException(); }
      catch (IOException e) { error(response, 400, "Solicitação inválida."); return; }
      request = new BufferedRequest(request, bytes);
    }
    String location;
    try { location = resolve(request, body); }
    catch (IllegalArgumentException e) { error(response, 400, e.getMessage()); return; }
    catch (org.springframework.dao.DataAccessException | IllegalStateException e) {
      org.slf4j.LoggerFactory.getLogger(DatabaseRoutingFilter.class).error("database_routing_failed supportId=ERRO-{}",
          com.acrisson.miniglpi.exception.ApiErrors.requestId(request),e);
      error(response, 503, "Banco da empresa indisponível. Tente novamente."); return;
    }
    if (location == null) { error(response, 401, "Entre pelo endereço da empresa ou informe o identificador do ambiente."); return; }
    try (var ignored = DatabaseScope.use(location)) { chain.doFilter(request, response); }
  }

  private String resolve(HttpServletRequest r, JsonNode body) {
    String path = r.getRequestURI();
    String explicit = r.getHeader("X-WHACRI-Tenant");
    if (body.hasNonNull("tenant") && !body.path("tenant").asText().isBlank()) {
      String supplied = body.path("tenant").asText();
      if (explicit != null && !explicit.equalsIgnoreCase(supplied)) throw new IllegalArgumentException("Empresa divergente.");
      explicit = supplied;
    }
    if (path.startsWith("/public/omnichannel/webhooks/") && path.split("/").length > 4) explicit = path.split("/")[4];
    if (path.startsWith("/public/saas/empresas/")) explicit = path.substring("/public/saas/empresas/".length());
    String auth = r.getHeader("Authorization");
    if (auth != null && auth.startsWith("Basic ")) {
      try {
        String username = new String(Base64.getDecoder().decode(auth.substring(6)), StandardCharsets.UTF_8).split(":", 2)[0];
        if (username.contains("|")) {
          String basicSlug = username.split("\\|", 2)[0];
          if (explicit != null && !explicit.equalsIgnoreCase(basicSlug)) throw new IllegalArgumentException("Empresa divergente.");
          explicit = basicSlug;
        }
      } catch (IllegalArgumentException e) { throw new IllegalArgumentException("Empresa ou credenciais inválidas."); }
    }
    if (explicit != null && !explicit.isBlank()) {
      String slug = explicit.trim().toLowerCase(Locale.ROOT);
      if (!slug.matches("[a-z0-9][a-z0-9-]{0,99}")) throw new IllegalArgumentException("Empresa inválida.");
      return databases.ready(slug) ? slug : null;
    }
    if (auth != null && auth.startsWith("Bearer ")) {
      if (auth.length() > 107) return null;
      return databases.tokenLocation("saas_access_session", SaasService.hash(auth.substring(7)));
    }
    if (path.endsWith("/verify") || path.endsWith("/reset")) {
      String token = body.path("token").asText();
      if (token.isBlank() || token.length() > 100) return null;
      String location = databases.tokenLocation("saas_action_token", SaasService.hash(token));
      if (location == null && path.endsWith("/reset")) location = databases.tokenLocation("saas_user_recovery_token", SaasService.hash(token));
      return location;
    }
    if (path.equals("/public/saas/accounts/login")) {
      String email = body.path("email").asText().trim().toLowerCase(Locale.ROOT);
      String password = body.path("password").asText();
      if (email.length() > 254 || password.length() > 72 || password.isBlank()) return null;
      var encoder = new BCryptPasswordEncoder();
      String found = null;
      for (String slug : databases.locations()) {
        var jdbc = new JdbcTemplate(databases.database(slug));
        var hashes = jdbc.queryForList("SELECT password_hash FROM saas_account WHERE lower(email)=? UNION SELECT senha FROM usuario WHERE lower(email)=?", String.class, email, email);
        if (hashes.stream().anyMatch(hash -> encoder.matches(password, hash))) {
          if (found != null) throw new IllegalArgumentException("Informe o identificador da empresa para escolher o ambiente.");
          found = slug;
        }
      }
      return found;
    }
    if (Set.of("/health", "/public/saas/plans", "/public/saas/accounts/signup",
        "/public/saas/accounts/forgot", "/public/saas/accounts/resend", "/public/saas/empresas").contains(path))
      return DatabaseScope.CONTROL;
    return null;
  }

  private void error(HttpServletResponse response, int status, String message) throws IOException {
    response.setStatus(status); response.setContentType("application/json"); response.setCharacterEncoding("UTF-8");
    mapper.writeValue(response.getWriter(), Map.of("message", message));
  }
  private static class BufferedRequest extends HttpServletRequestWrapper {
    private final byte[] bytes;
    BufferedRequest(HttpServletRequest request, byte[] bytes) { super(request); this.bytes = bytes; }
    @Override public ServletInputStream getInputStream() {
      var stream = new ByteArrayInputStream(bytes);
      return new ServletInputStream() {
        public int read() { return stream.read(); }
        public boolean isFinished() { return stream.available() == 0; }
        public boolean isReady() { return true; }
        public void setReadListener(ReadListener listener) { throw new UnsupportedOperationException(); }
      };
    }
    @Override public BufferedReader getReader() { return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8)); }
  }
}
