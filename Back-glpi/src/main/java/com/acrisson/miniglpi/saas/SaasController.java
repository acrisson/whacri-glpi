package com.acrisson.miniglpi.saas;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class SaasController {
  private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(SaasController.class);
  private final SaasService service;
  private final AccountMail accountMail;
  private final com.acrisson.miniglpi.tenant.TenantDatabases databases;
  private final com.acrisson.miniglpi.tenant.TenantDatabaseProvisioner provisioner;

  public record Login(
      @NotBlank @Email @Size(max = 254) String email,
      @NotBlank @Size(max = 72) String password,
      @Size(max = 100) String tenant,
      boolean remember) {}

  public record Signup(
      @NotBlank @Size(max = 160) String company,
      @NotBlank @Size(max = 160) String name,
      @NotBlank @Email @Size(max = 254) String email,
      @NotBlank @Size(min = 8, max = 72) String password,
      @NotBlank @Pattern(regexp="[a-z0-9][a-z0-9-]{1,62}", message="Use de 2 a 63 letras minúsculas, números ou hífens; comece com letra ou número.") @Size(max = 63) String slug) {}

  public record EmailRequest(@NotBlank @Email @Size(max = 254) String email) {}

  public record TokenRequest(
      @NotBlank @Size(max = 100) String token, @Size(max = 72) String password) {}

  public record Selection(@NotNull UUID membershipId) {}

  public record WorkspaceUpdate(
      @Size(max = 160) String name,
      @Size(max = 7) String primaryColor,
      boolean onboardingDismissed) {}

  public record PlatformUpdate(
      Boolean active,
      @Size(max = 20) String plan,
      @Size(max = 30) String status,
      Integer trialDays) {}

  private static final Map<String, String> EMAIL_RESPONSE =
      Map.of(
          "message", "Se os dados estiverem cadastrados, você receberá as instruções por e-mail.");

  private AccessSession current(HttpServletRequest r) {
    Object s = r.getAttribute("saas.session");
    if (!(s instanceof AccessSession session))
      throw new AccessDeniedException("Entre pela tela de acesso da plataforma.");
    return session;
  }

  @PostMapping("/public/saas/accounts/login")
  public Object login(@Valid @RequestBody Login body, HttpServletRequest r) {
    return service.login(
        body.email(), body.password(), body.tenant(), body.remember(), r.getHeader("User-Agent"));
  }

  @PostMapping("/public/saas/accounts/signup")
  @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
  public Object signup(@Valid @RequestBody Signup body, HttpServletRequest request) {
    long started=System.nanoTime();
    String suppliedId=request.getHeader("X-Request-Id");
    String operationId=suppliedId!=null && suppliedId.matches("[a-f0-9-]{36}") ? suppliedId : UUID.randomUUID().toString();
    log.info("event=signup_started operationId={}",operationId);
    try {
    service.validateSignup(body);
    accountMail.requireConfigured();
    if (databases.enabled()) provisioner.create(body.slug().trim().toLowerCase(Locale.ROOT), () -> service.signup(body));
    else service.signup(body);
    log.info("event=signup_committed operationId={} durationMs={}",operationId,(System.nanoTime()-started)/1_000_000);
    return Map.of("message", "Cadastro realizado. Confira seu e-mail para ativar o ambiente.");
    } catch (RuntimeException e) {
      log.warn("event=signup_failed operationId={} failureType={} durationMs={}",operationId,e.getClass().getSimpleName(),(System.nanoTime()-started)/1_000_000);
      throw e;
    }
  }

  @PostMapping("/public/saas/accounts/forgot")
  public Object forgot(@Valid @RequestBody EmailRequest body) {
    if (databases.enabled()) {
      for (String slug : databases.locations()) {
        try (var scope = com.acrisson.miniglpi.tenant.DatabaseScope.use(slug)) { service.forgot(body.email()); }
      }
    } else service.forgot(body.email());
    return EMAIL_RESPONSE;
  }

  @PostMapping("/public/saas/accounts/resend")
  public Object resend(@Valid @RequestBody EmailRequest body) {
    if (databases.enabled()) {
      for (String slug : databases.locations()) {
        try (var scope = com.acrisson.miniglpi.tenant.DatabaseScope.use(slug)) { service.resend(body.email()); }
      }
    } else service.resend(body.email());
    return EMAIL_RESPONSE;
  }

  @PostMapping("/public/saas/accounts/verify")
  public Object verify(@Valid @RequestBody TokenRequest body) {
    service.consume(body.token(), "VERIFY", null);
    return Map.of("message", "E-mail confirmado. Seu ambiente está pronto para o primeiro acesso.");
  }

  @PostMapping("/public/saas/accounts/reset")
  public Object reset(@Valid @RequestBody TokenRequest body) {
    service.consume(body.token(), "RESET", body.password());
    return Map.of("message", "Senha redefinida. Entre novamente em seus dispositivos.");
  }

  @GetMapping("/public/saas/plans")
  public Object plans() {
    return PlanCatalog.plans();
  }

  @GetMapping("/saas/account")
  public Object account(HttpServletRequest r) {
    return service.state(current(r));
  }

  @PostMapping("/saas/select")
  public Object select(@Valid @RequestBody Selection body, HttpServletRequest r) {
    return service.select(current(r), body.membershipId());
  }

  @PostMapping("/saas/logout")
  public Object logout(HttpServletRequest r) {
    service.logout(current(r));
    return Map.of("success", true);
  }

  @GetMapping("/saas/sessions")
  public Object sessions(HttpServletRequest r) {
    return service.listSessions(current(r));
  }

  @DeleteMapping("/saas/sessions/{id}")
  public Object revoke(@PathVariable UUID id, HttpServletRequest r) {
    service.revoke(current(r), id, false);
    return Map.of("success", true);
  }

  @PostMapping("/saas/sessions/revoke-others")
  public Object revokeOthers(HttpServletRequest r) {
    service.revoke(current(r), null, true);
    return Map.of("success", true);
  }

  @GetMapping("/saas/workspace")
  public Object workspace(HttpServletRequest r) {
    return service.workspace(current(r));
  }

  public record BrandingUpdate(@NotNull @Size(max = 350000) String logo) {}

  @GetMapping("/saas/workspace/branding")
  public Object branding(HttpServletRequest r) {
    return service.branding(current(r));
  }

  @PutMapping("/saas/workspace/branding")
  public Object updateBranding(@Valid @RequestBody BrandingUpdate body, HttpServletRequest r) {
    service.updateBranding(current(r), body.logo());
    return service.branding(current(r));
  }

  @PatchMapping("/saas/workspace")
  public Object updateWorkspace(@Valid @RequestBody WorkspaceUpdate body, HttpServletRequest r) {
    service.updateWorkspace(
        current(r), body.name(), body.primaryColor(), body.onboardingDismissed());
    return service.workspace(current(r));
  }

  @GetMapping("/platform/tenants")
  public Object tenants(@RequestParam(defaultValue = "0") int page, HttpServletRequest r) {
    if (databases.enabled()) {
      var session = current(r); service.assertPlatform(session);
      List<Map<String, Object>> result = new ArrayList<>();
      for (String slug : databases.slugs().stream().skip(Math.max(0L, (long) page) * 50).limit(50).toList()) {
        try (var scope = com.acrisson.miniglpi.tenant.DatabaseScope.use(slug)) {
          result.addAll(service.platformTenants(session, 0));
        }
      }
      return result;
    }
    return service.platformTenants(current(r), page);
  }

  @PatchMapping("/platform/tenants/{id}")
  public Object updateTenant(
      @PathVariable UUID id, @Valid @RequestBody PlatformUpdate body, HttpServletRequest r) {
    var session = current(r);
    if (databases.enabled()) {
      service.assertPlatform(session);
      String target = null;
      for (String slug : databases.slugs()) {
        if (new org.springframework.jdbc.core.JdbcTemplate(databases.database(slug)).queryForObject(
            "SELECT count(*) FROM saas_tenant_profile WHERE id=?", Long.class, id) > 0) { target = slug; break; }
      }
      if (target == null) throw new IllegalArgumentException("Empresa não encontrada.");
      try (var scope = com.acrisson.miniglpi.tenant.DatabaseScope.use(target)) { service.platformUpdate(session, id, body); }
    } else service.platformUpdate(session, id, body);
    return Map.of("success", true);
  }
}
