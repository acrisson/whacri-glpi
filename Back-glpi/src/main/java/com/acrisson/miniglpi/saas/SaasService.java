package com.acrisson.miniglpi.saas;

import com.acrisson.miniglpi.config.WorkflowDataInitializer;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import com.acrisson.miniglpi.security.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional
public class SaasService {
  private final AccountRepository accounts;
  private final MembershipRepository memberships;
  private final TenantProfileRepository profiles;
  private final AccessSessionRepository sessions;
  private final ActionTokenRepository tokens;
  private final UserRecoveryTokenRepository userRecoveryTokens;
  private final UsuarioRepository users;
  private final EmpresaOmnichannelRepository companies;
  private final PasswordEncoder encoder;
  private final AccountMail mail;
  private final WorkflowDataInitializer workflows;
  private final AuditRepository audits;
  private final ChamadoRepository tickets;
  private final CentroCustoRepository centers;
  private static final SecureRandom RANDOM = new SecureRandom();

  public static String hash(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String secret() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  private static BadCredentialsException invalid() {
    return new BadCredentialsException("E-mail ou senha inválidos.");
  }

  private static boolean usable(Membership m) {
    return m.isActive()
        && Boolean.TRUE.equals(m.getUsuario().getAtivo())
        && m.getUsuario().getEmpresa().isAtiva()
        && Objects.equals(m.getCredentialProof(), hash(m.getUsuario().getSenha()));
  }

  public Map<String, Object> login(
      String email, String password, String slug, boolean remember, String agent) {
    String normalized = email.trim().toLowerCase(Locale.ROOT);
    if (password == null || password.getBytes(StandardCharsets.UTF_8).length > 72) throw invalid();
    Account account = accounts.findByEmail(normalized).orElse(null);
    // Ownership of legacy rows is proven by the password, never by matching email alone.
    if (account == null) {
      List<Usuario> matches =
          users.findByEmailIgnoreCase(normalized).stream()
              .filter(u -> Boolean.TRUE.equals(u.getAtivo()) && u.getEmpresa().isAtiva())
              .filter(u -> encoder.matches(password, u.getSenha()))
              .toList();
      if (matches.isEmpty()) {
        encoder.matches(password, "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy");
        throw invalid();
      }
      account = new Account();
      account.setEmail(normalized);
      account.setName(matches.getFirst().getNome());
      account.setPasswordHash(encoder.encode(password));
      account.setVerified(true);
      accounts.save(account);
    } else if (!encoder.matches(password, account.getPasswordHash()) || !account.isVerified()) {
      throw invalid();
    }
    if (!account.isPlatformAdmin()) {
      for (Usuario user : users.findByEmailIgnoreCase(normalized)) {
        if (Boolean.TRUE.equals(user.getAtivo())
            && user.getEmpresa().isAtiva()
            && encoder.matches(password, user.getSenha())
            && memberships.findByUsuarioId(user.getId()).isEmpty()) {
          Membership m = new Membership();
          m.setAccount(account);
          m.setUsuario(user);
          m.setCredentialProof(hash(user.getSenha()));
          memberships.save(m);
          profile(user.getEmpresa());
        }
      }
    }
    List<Membership> available =
        memberships.findByAccountId(account.getId()).stream().filter(SaasService::usable).toList();
    Membership selected = null;
    if (slug != null && !slug.isBlank()) {
      selected =
          available.stream()
              .filter(m -> m.getUsuario().getEmpresa().getSlug().equalsIgnoreCase(slug))
              .findFirst()
              .orElseThrow(SaasService::invalid);
    } else if (available.size() == 1 && !account.isPlatformAdmin()) selected = available.getFirst();
    if (available.isEmpty() && !account.isPlatformAdmin()) throw invalid();
    audit(account, null, "LOGIN_SUCCESS");
    return issue(account, selected, remember, agent);
  }

  private Map<String, Object> issue(
      Account account, Membership membership, boolean remember, String agent) {
    String raw = secret();
    AccessSession s = new AccessSession();
    s.setAccount(account);
    s.setMembership(membership);
    s.setTokenHash(hash(raw));
    s.setRemembered(remember);
    s.setExpiresAt(Instant.now().plus(remember ? Duration.ofDays(7) : Duration.ofHours(8)));
    s.setUserAgent(agent == null ? "Navegador" : agent.substring(0, Math.min(agent.length(), 200)));
    if (membership != null) {
      s.setCredentialVersion(hash(membership.getUsuario().getSenha()));
      membership.setLastAccessAt(Instant.now());
    }
    sessions.save(s);
    Map<String, Object> result = new LinkedHashMap<>(state(s));
    result.put("credential", "Bearer " + raw);
    return result;
  }

  public AccessSession authenticate(String raw) {
    if (raw.length() > 100) throw invalid();
    AccessSession s = sessions.findByTokenHash(hash(raw)).orElseThrow(SaasService::invalid);
    Instant now = Instant.now();
    if (s.isRevoked()
        || !s.getAccount().isVerified()
        || s.getExpiresAt().isBefore(now)
        || (!s.isRemembered() && s.getLastSeenAt().plus(Duration.ofMinutes(30)).isBefore(now)))
      throw invalid();
    Membership m = s.getMembership();
    if (m != null
        && (!usable(m)
            || !Objects.equals(s.getCredentialVersion(), hash(m.getUsuario().getSenha()))))
      throw invalid();
    if (s.getLastSeenAt().plusSeconds(60).isBefore(now)) {
      s.setLastSeenAt(now);
      sessions.save(s);
    }
    return s;
  }

  public Map<String, Object> state(AccessSession session) {
    Account a = session.getAccount();
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("name", a.getName());
    result.put("email", a.getEmail());
    result.put("platformAdmin", a.isPlatformAdmin());
    result.put(
        "workspaces",
        memberships.findByAccountId(a.getId()).stream()
            .filter(SaasService::usable)
            .map(
                m -> {
                  var u = m.getUsuario();
                  return Map.of(
                      "id",
                      m.getId(),
                      "name",
                      u.getEmpresa().getNome(),
                      "slug",
                      u.getEmpresa().getSlug(),
                      "role",
                      role(u),
                      "lastAccessAt",
                      m.getLastAccessAt() == null ? "" : m.getLastAccessAt().toString());
                })
            .toList());
    result.put(
        "tenant",
        session.getMembership() == null
            ? ""
            : session.getMembership().getUsuario().getEmpresa().getSlug());
    return result;
  }

  private static String role(Usuario u) {
    return switch (u.getRole()) {
      case ADMIN -> "TENANT_ADMIN";
      case TECNICO -> "AGENT";
      case USUARIO -> "CLIENT";
    };
  }

  public Map<String, Object> select(AccessSession session, UUID membershipId) {
    Membership m =
        memberships
            .findById(membershipId)
            .filter(x -> x.getAccount().getId().equals(session.getAccount().getId()) && usable(x))
            .orElseThrow(() -> new AccessDeniedException("Ambiente não autorizado."));
    session.setRevoked(true);
    sessions.save(session);
    com.acrisson.miniglpi.websocket.RealtimeWebSocket.revoke(session.getId());
    return issue(session.getAccount(), m, session.isRemembered(), session.getUserAgent());
  }

  public void logout(AccessSession s) {
    s.setRevoked(true);
    sessions.save(s);
    com.acrisson.miniglpi.websocket.RealtimeWebSocket.revoke(s.getId());
    audit(
        s.getAccount(),
        s.getMembership() == null ? null : s.getMembership().getUsuario().getEmpresa().getId(),
        "LOGOUT");
  }

  public List<Map<String, Object>> listSessions(AccessSession current) {
    return sessions.findByAccountIdAndRevokedFalse(current.getAccount().getId()).stream()
        .filter(s -> s.getExpiresAt().isAfter(Instant.now()))
        .map(
            s ->
                Map.<String, Object>of(
                    "id",
                    s.getId(),
                    "device",
                    s.getUserAgent(),
                    "createdAt",
                    s.getCreatedAt(),
                    "lastSeenAt",
                    s.getLastSeenAt(),
                    "current",
                    s.getId().equals(current.getId())))
        .toList();
  }

  public void revoke(AccessSession current, UUID id, boolean others) {
    for (AccessSession s : sessions.findByAccountIdAndRevokedFalse(current.getAccount().getId())) {
      if ((others && !s.getId().equals(current.getId())) || (!others && s.getId().equals(id))) {
        s.setRevoked(true);
        sessions.save(s);
        com.acrisson.miniglpi.websocket.RealtimeWebSocket.revoke(s.getId());
      }
    }
  }

  public void validateSignup(SaasController.Signup request) {
    com.acrisson.miniglpi.service.UsuarioService.validarSenha(request.password());
    String slug = request.slug().trim().toLowerCase(Locale.ROOT);
    if (!slug.matches("[a-z0-9][a-z0-9-]{1,62}")
        || Set.of(
                "api",
                "auth",
                "dev",
                "login",
                "cadastro",
                "planos",
                "plataforma",
                "ambientes",
                "seguranca",
                "verificar-email",
                "redefinir-senha",
                "recuperar-senha")
            .contains(slug))
      throw new com.acrisson.miniglpi.exception.BusinessException("Escolha outro endereço para o ambiente.");
    if (companies.findBySlugIgnoreCase(slug).isPresent())
      throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Este endereço do ambiente já está em uso. Entre na conta existente ou escolha outro endereço.");
    String email = request.email().trim().toLowerCase(Locale.ROOT);
    if (accounts.findByEmail(email).isPresent() || !users.findByEmailIgnoreCase(email).isEmpty())
      throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Este e-mail já está cadastrado. Entre na sua conta ou recupere a senha.");
  }

  public void signup(SaasController.Signup request) {
    validateSignup(request);
    mail.requireConfigured();
    String slug=request.slug().trim().toLowerCase(Locale.ROOT);
    String email=request.email().trim().toLowerCase(Locale.ROOT);
    Account a = new Account();
      a.setEmail(email);
      a.setName(request.name().trim());
      a.setPasswordHash(encoder.encode(request.password()));
      accounts.save(a);
    EmpresaOmnichannel company =
        companies.save(
            EmpresaOmnichannel.builder()
                .nome(request.company().trim())
                .slug(slug)
                .ativa(false)
                .build());
    TenantProfile p = profile(company);
    p.setPlan("TRIAL");
    p.setSubscriptionStatus("PENDING_VERIFICATION");
    profiles.save(p);
    Usuario user =
        users.save(
            Usuario.builder()
                .empresa(company)
                .nome(a.getName())
                .email(a.getEmail())
                .senha(a.getPasswordHash())
                .role(Role.ADMIN)
                .ativo(false)
                .cargo("Administrador")
                .build());
    Membership m = new Membership();
    m.setAccount(a);
    m.setUsuario(user);
    m.setCredentialProof(hash(user.getSenha()));
    memberships.save(m);
    deliver(a, p, "VERIFY");
    audit(a, company.getId(), "TENANT_CREATED");
  }

  private void deliver(Account a, TenantProfile pending, String purpose) {
    String raw = secret();
    ActionToken t = new ActionToken();
    t.setAccount(a);
    t.setPendingTenant(pending);
    t.setPurpose(purpose);
    t.setTokenHash(hash(raw));
    t.setExpiresAt(Instant.now().plus(Duration.ofMinutes(purpose.equals("VERIFY") ? 60 : 20)));
    tokens.save(t);
    mail.send(a.getEmail(), purpose, raw);
  }

  public void forgot(String email) {
    mail.requireConfigured();
    accounts
        .findByEmail(email.trim().toLowerCase(Locale.ROOT))
        .filter(Account::isVerified)
        .ifPresent(a -> deliver(a, null, "RESET"));
    for (Usuario user : users.findByEmailIgnoreCase(email.trim().toLowerCase(Locale.ROOT))) {
      if (!Boolean.TRUE.equals(user.getAtivo()) || !user.getEmpresa().isAtiva()
          || memberships.findByUsuarioId(user.getId()).isPresent()) continue;
      String raw=secret();
      var token=new UserRecoveryToken();token.setUsuario(user);token.setTokenHash(hash(raw));
      token.setCredentialProof(hash(user.getEmail().toLowerCase(Locale.ROOT) + "|" + user.getSenha()));
      token.setExpiresAt(Instant.now().plus(Duration.ofMinutes(20)));userRecoveryTokens.save(token);
      mail.send(user.getEmail(), "RESET", raw);
    }
  }

  public void resend(String email) {
    mail.requireConfigured();
    accounts
        .findByEmail(email.trim().toLowerCase(Locale.ROOT))
        .ifPresent(
            a ->
                memberships
                    .findByAccountId(a.getId())
                    .forEach(
                        m -> {
                          TenantProfile p = profile(m.getUsuario().getEmpresa());
                          if ("PENDING_VERIFICATION".equals(p.getSubscriptionStatus()))
                            deliver(a, p, "VERIFY");
                        }));
  }

  public void consume(String raw, String purpose, String password) {
    if (raw == null || raw.length() > 100)
      throw new com.acrisson.miniglpi.exception.BusinessException("Link inválido ou expirado.");
    if (purpose.equals("RESET") && consumeUserRecovery(raw,password)) return;
    ActionToken t =
        tokens
            .findByTokenHash(hash(raw))
            .filter(
                x ->
                    x.getPurpose().equals(purpose)
                        && x.getUsedAt() == null
                        && x.getExpiresAt().isAfter(Instant.now()))
            .orElseThrow(() -> new com.acrisson.miniglpi.exception.BusinessException("Link inválido ou expirado."));
    Account a = t.getAccount();
    if (purpose.equals("VERIFY")) {
      TenantProfile p = t.getPendingTenant();
      if (!"PENDING_VERIFICATION".equals(p.getSubscriptionStatus()))
        throw new com.acrisson.miniglpi.exception.BusinessException("Este ambiente já foi confirmado.");
      a.setVerified(true);
      p.getEmpresa().setAtiva(true);
      companies.save(p.getEmpresa());
      p.setSubscriptionStatus("TRIAL");
      p.setTrialEndsAt(Instant.now().plus(Duration.ofDays(14)));
      profiles.save(p);
      for (Membership m : memberships.findByAccountId(a.getId()))
        if (m.getUsuario().getEmpresa().getId().equals(p.getEmpresa().getId())) {
          m.getUsuario().setAtivo(true);
          users.save(m.getUsuario());
        }
      workflows.seedWorkflowSolicitacaoComputador(p.getEmpresa());
      audit(a, p.getEmpresa().getId(), "EMAIL_VERIFIED");
    } else {
      com.acrisson.miniglpi.service.UsuarioService.validarSenha(password);
      a.setPasswordHash(encoder.encode(password));
      for (Membership m : memberships.findByAccountId(a.getId())) {
        if (!usable(m)) continue;
        m.getUsuario().setSenha(a.getPasswordHash());
        m.setCredentialProof(hash(a.getPasswordHash()));
        users.save(m.getUsuario());
        memberships.save(m);
      }
      for (AccessSession s : sessions.findByAccountIdAndRevokedFalse(a.getId())) {
        s.setRevoked(true);
        sessions.save(s);
        com.acrisson.miniglpi.websocket.RealtimeWebSocket.revoke(s.getId());
      }
      for (ActionToken outstanding : tokens.findByAccountIdAndUsedAtIsNull(a.getId())) {
        if ("RESET".equals(outstanding.getPurpose())) {
          outstanding.setUsedAt(Instant.now());
          tokens.save(outstanding);
        }
      }
      audit(a, null, "PASSWORD_RESET");
    }
    accounts.save(a);
    t.setUsedAt(Instant.now());
    tokens.save(t);
  }

  private boolean consumeUserRecovery(String raw,String password) {
    var recovery=userRecoveryTokens.findByTokenHash(hash(raw)).orElse(null);
    if (recovery==null) return false;
    Usuario user=recovery.getUsuario();
    if (recovery.getUsedAt()!=null || !recovery.getExpiresAt().isAfter(Instant.now())
        || !Objects.equals(recovery.getCredentialProof(),hash(user.getEmail().toLowerCase(Locale.ROOT) + "|" + user.getSenha()))
        || !Boolean.TRUE.equals(user.getAtivo()) || !user.getEmpresa().isAtiva())
      throw new com.acrisson.miniglpi.exception.BusinessException("Link inválido ou expirado.");
    com.acrisson.miniglpi.service.UsuarioService.validarSenha(password);
    user.setSenha(encoder.encode(password));users.save(user);
    // The user may have signed in since requesting recovery. Invalidate that account's sessions too.
    memberships.findByUsuarioId(user.getId()).ifPresent(m -> {
      m.setCredentialProof(hash(user.getSenha()));memberships.save(m);
      Account account=m.getAccount();account.setPasswordHash(user.getSenha());accounts.save(account);
      for (AccessSession session:sessions.findByAccountIdAndRevokedFalse(account.getId())) {
        session.setRevoked(true);sessions.save(session);
        com.acrisson.miniglpi.websocket.RealtimeWebSocket.revoke(session.getId());
      }
      audit(account,user.getEmpresa().getId(),"PASSWORD_RESET");
    });
    for (UserRecoveryToken token:userRecoveryTokens.findByUsuarioIdAndUsedAtIsNull(user.getId())) {
      token.setUsedAt(Instant.now());userRecoveryTokens.save(token);
    }
    return true;
  }

  public TenantProfile profile(EmpresaOmnichannel company) {
    return profiles
        .findByEmpresaId(company.getId())
        .orElseGet(
            () -> {
              TenantProfile p = new TenantProfile();
              p.setEmpresa(company);
              return profiles.save(p);
            });
  }

  public Map<String, Object> workspace(AccessSession session) {
    Membership m = requireMembership(session);
    EmpresaOmnichannel c = m.getUsuario().getEmpresa();
    TenantProfile p = profile(c);
    List<Usuario> tenantUsers = users.findAllByEmpresaIdOrderByNomeAsc(c.getId());
    return Map.of(
        "id",
        p.getId(),
        "name",
        c.getNome(),
        "slug",
        c.getSlug(),
        "plan",
        p.getPlan(),
        "subscriptionStatus",
        p.getSubscriptionStatus(),
        "features",
        PlanCatalog.features(p.getPlan()),
        "primaryColor",
        p.getPrimaryColor(),
        "onboardingDismissed",
        p.isOnboardingDismissed(),
        "checklist",
        List.of(
            Map.of("label", "Empresa criada", "done", true, "destination", "dashboard"),
            Map.of(
                "label",
                "Adicionar um atendente",
                "done",
                tenantUsers.stream().anyMatch(u -> u.getRole() == Role.TECNICO),
                "destination",
                "usuarios"),
            Map.of(
                "label",
                "Configurar centro de custo",
                "done",
                !centers.findAllByEmpresaId(c.getId()).isEmpty(),
                "destination",
                "centros-custo"),
            Map.of(
                "label",
                "Criar o primeiro chamado",
                "done",
                !tickets.findAllByEmpresaId(c.getId()).isEmpty(),
                "destination",
                "chamados")));
  }

  public void updateWorkspace(AccessSession session, String name, String color, boolean dismissed) {
    Membership m = requireMembership(session);
    if (!Permissions.forRole(m.getUsuario().getRole()).contains("tenant.manage"))
      throw new AccessDeniedException("Permissão necessária: tenant.manage");
    TenantProfile p = profile(m.getUsuario().getEmpresa());
    if (name != null && !name.isBlank() && name.length() <= 160) {
      p.getEmpresa().setNome(name.trim());
      companies.save(p.getEmpresa());
    }
    if (color != null) {
      if (!color.matches("#[0-9a-fA-F]{6}")) throw new com.acrisson.miniglpi.exception.BusinessException("Cor inválida.");
      p.setPrimaryColor(color);
    }
    p.setOnboardingDismissed(dismissed);
    p.setUpdatedAt(Instant.now());
    profiles.save(p);
    audit(session.getAccount(), p.getEmpresa().getId(), "TENANT_UPDATED");
  }

  public Map<String, Object> branding(AccessSession session) {
    Membership m = requireMembership(session);
    TenantProfile p = profile(m.getUsuario().getEmpresa());
    return Map.of("logo", p.getLogo() == null ? "" : p.getLogo(),
        "name", m.getUsuario().getEmpresa().getNome(),
        "canManage", m.getUsuario().getRole() == Role.ADMIN);
  }

  public void updateBranding(AccessSession session, String logo) {
    Membership m = requireMembership(session);
    if (m.getUsuario().getRole() != Role.ADMIN)
      throw new AccessDeniedException("Somente o administrador pode alterar a logomarca.");
    if (!logo.isEmpty()) {
      if (logo.length() > 350000 || !logo.startsWith("data:image/png;base64,"))
        throw new com.acrisson.miniglpi.exception.BusinessException("Envie uma imagem PNG de até 256 KB.");
      try {
        byte[] bytes = Base64.getDecoder().decode(logo.substring(22));
        if (bytes.length > 262144) throw new IllegalArgumentException();
        try (var input = javax.imageio.ImageIO.createImageInputStream(new java.io.ByteArrayInputStream(bytes))) {
          var readers = javax.imageio.ImageIO.getImageReaders(input);
          if (!readers.hasNext()) throw new IllegalArgumentException();
          var reader = readers.next();
          try {
            reader.setInput(input);
            if (!"png".equalsIgnoreCase(reader.getFormatName()) || reader.getWidth(0) > 1024
                || reader.getHeight(0) > 1024 || reader.read(0) == null)
              throw new IllegalArgumentException();
          } finally { reader.dispose(); }
        }
      } catch (Exception e) {
        throw new com.acrisson.miniglpi.exception.BusinessException("Imagem inválida. Use PNG de até 256 KB e 1024 × 1024 pixels.");
      }
    }
    TenantProfile p = profile(m.getUsuario().getEmpresa());
    p.setLogo(logo.isEmpty() ? null : logo);
    p.setUpdatedAt(Instant.now());
    profiles.save(p);
    audit(session.getAccount(), p.getEmpresa().getId(), "TENANT_BRANDING_UPDATED");
  }

  private Membership requireMembership(AccessSession s) {
    if (s.getMembership() == null || !usable(s.getMembership()))
      throw new AccessDeniedException("Escolha um ambiente autorizado.");
    return s.getMembership();
  }

  public void assertPlatform(AccessSession s) {
    if (!s.getAccount().isPlatformAdmin() || s.getMembership() != null)
      throw new AccessDeniedException("Área exclusiva da plataforma.");
  }

  public List<Map<String, Object>> platformTenants(AccessSession session, int page) {
    assertPlatform(session);
    return companies.findAll(PageRequest.of(Math.max(0, page), 50)).stream()
        .map(
            c -> {
              TenantProfile p = profile(c);
              Map<String, Object> view = new LinkedHashMap<>();
              view.put("id", p.getId());
              view.put("name", c.getNome());
              view.put("slug", c.getSlug());
              view.put("active", c.isAtiva());
              view.put("plan", p.getPlan());
              view.put("subscriptionStatus", p.getSubscriptionStatus());
              view.put("createdAt", p.getCreatedAt());
              view.put("trialEndsAt", p.getTrialEndsAt());
              view.put("users", users.countByEmpresaId(c.getId()));
              view.put("tickets", tickets.countByEmpresaId(c.getId()));
              return view;
            })
        .toList();
  }

  public void platformUpdate(AccessSession session, UUID id, SaasController.PlatformUpdate change) {
    assertPlatform(session);
    TenantProfile p =
        profiles
            .findById(id)
            .orElseThrow(() -> new com.acrisson.miniglpi.exception.BusinessException("Empresa não encontrada."));
    if ("PENDING_VERIFICATION".equals(p.getSubscriptionStatus()))
      throw new com.acrisson.miniglpi.exception.BusinessException("Confirme o e-mail antes de alterar a assinatura.");
    if (change.plan() != null) {
      PlanCatalog.features(change.plan());
      p.setPlan(change.plan());
    }
    if (change.status() != null) {
      if (!Set.of("TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELED").contains(change.status()))
        throw new com.acrisson.miniglpi.exception.BusinessException("Status inválido.");
      p.setSubscriptionStatus(change.status());
    }
    if (change.trialDays() != null) {
      if (change.trialDays() < 1 || change.trialDays() > 365)
        throw new com.acrisson.miniglpi.exception.BusinessException("Informe de 1 a 365 dias.");
      p.setTrialEndsAt(Instant.now().plus(Duration.ofDays(change.trialDays())));
    }
    if (change.active() != null) {
      if ("PENDING_VERIFICATION".equals(p.getSubscriptionStatus()))
        throw new com.acrisson.miniglpi.exception.BusinessException("Confirme o e-mail antes de ativar.");
      p.getEmpresa().setAtiva(change.active());
      companies.save(p.getEmpresa());
    }
    if (Set.of("SUSPENDED", "CANCELED").contains(p.getSubscriptionStatus())) {
      p.getEmpresa().setAtiva(false);
      companies.save(p.getEmpresa());
    }
    p.setUpdatedAt(Instant.now());
    profiles.save(p);
    audit(session.getAccount(), p.getEmpresa().getId(), "PLAN_CHANGED");
  }

  private void audit(Account account, Long tenant, String action) {
    AuditEvent e = new AuditEvent();
    e.setActor(account.getId().toString());
    e.setEmpresaId(tenant);
    e.setAction(action);
    e.setResource("saas");
    e.setOccurredAt(Instant.now());
    e.setStatus(200);
    audits.save(e);
  }
}
