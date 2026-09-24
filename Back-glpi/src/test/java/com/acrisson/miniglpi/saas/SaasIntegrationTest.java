package com.acrisson.miniglpi.saas;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
      "spring.config.import=",
      "spring.datasource.url=jdbc:h2:mem:saas;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
      "spring.datasource.driver-class-name=org.h2.Driver",
      "spring.datasource.username=sa",
      "spring.datasource.password=",
      "spring.jpa.hibernate.ddl-auto=create-drop",
      "app.bootstrap-admin.enabled=false",
      "app.workflow.internal-key=test-only-internal-key-at-least-32",
      "app.saas.provisioning-key=test-only-provisioning-key-at-least-32"
    })
class SaasIntegrationTest {
  @Autowired TestRestTemplate http;
  @Autowired UsuarioRepository users;
  @org.springframework.test.context.bean.override.mockito.MockitoSpyBean EmpresaOmnichannelRepository companies;
  @Autowired AccountRepository accounts;
  @Autowired MembershipRepository memberships;
  @Autowired AccessSessionRepository sessions;
  @Autowired PasswordEncoder encoder;
  @MockitoBean AccountMail mail;
  static final String PASSWORD = "Saas-test-password-123";
  String email;

  @BeforeEach
  void setup() {
    email = UUID.randomUUID() + "@example.com";
    http.getRestTemplate()
        .setRequestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory());
  }

  Usuario user(String tenant, Role role, String password) {
    var c =
        companies.save(EmpresaOmnichannel.builder().nome(tenant).slug(tenant).ativa(true).build());
    return users.save(
        Usuario.builder()
            .empresa(c)
            .nome("Teste")
            .email(email)
            .senha(encoder.encode(password))
            .role(role)
            .ativo(true)
            .build());
  }

  String slug() {
    return "tenant-" + UUID.randomUUID();
  }

  ResponseEntity<Map> req(String url, HttpMethod method, Object body, String token) {
    HttpHeaders h = new HttpHeaders();
    h.setContentType(MediaType.APPLICATION_JSON);
    if (token != null) h.set("Authorization", token);
    return http.exchange(url, method, new HttpEntity<>(body, h), Map.class);
  }

  Map login(String tenant) {
    var body = new HashMap<String, Object>();
    body.put("email", email);
    body.put("password", PASSWORD);
    if (tenant != null) body.put("tenant", tenant);
    var r = req("/public/saas/accounts/login", HttpMethod.POST, body, null);
    assertEquals(200, r.getStatusCode().value(), String.valueOf(r.getBody()));
    return r.getBody();
  }

  String credential(Map data) {
    return (String) data.get("credential");
  }

  @Test
  void oneWorkspaceSelectedAndExistingApiStillWorks() {
    String a = slug();
    user(a, Role.ADMIN, PASSWORD);
    var data = login(null);
    assertEquals(a, data.get("tenant"));
    var me = req("/auth/me", HttpMethod.GET, null, credential(data));
    assertEquals(200, me.getStatusCode().value());
    assertEquals(email, me.getBody().get("email"));
    assertFalse(me.getBody().containsKey("senha"));
  }

  @Test
  void brandingIsSharedWithinCompanyAndOnlyAdminCanChangeIt() throws Exception {
    String a = slug();
    Usuario admin = user(a, Role.ADMIN, PASSWORD);
    String adminToken = credential(login(a));
    var image = new java.awt.image.BufferedImage(2, 2, java.awt.image.BufferedImage.TYPE_INT_ARGB);
    var output = new java.io.ByteArrayOutputStream();
    javax.imageio.ImageIO.write(image, "png", output);
    String logo = "data:image/png;base64," + Base64.getEncoder().encodeToString(output.toByteArray());
    String path = "/saas/workspace/branding";
    assertEquals(200, req(path, HttpMethod.PUT, Map.of("logo", logo), adminToken).getStatusCode().value());

    email = UUID.randomUUID() + "@example.com";
    users.save(Usuario.builder().empresa(admin.getEmpresa()).nome("Atendente").email(email)
        .senha(encoder.encode(PASSWORD)).role(Role.TECNICO).ativo(true).build());
    String memberToken = credential(login(a));
    var shared = req(path, HttpMethod.GET, null, memberToken).getBody();
    assertEquals(logo, shared.get("logo"));
    assertEquals(false, shared.get("canManage"));
    assertEquals(403, req(path, HttpMethod.PUT, Map.of("logo", ""), memberToken).getStatusCode().value());

    String b = slug();
    user(b, Role.ADMIN, PASSWORD);
    String otherToken = credential(login(b));
    assertEquals("", req(path, HttpMethod.GET, null, otherToken).getBody().get("logo"));
    assertEquals(400, req(path, HttpMethod.PUT, Map.of("logo", "data:image/png;base64,invalid"), adminToken).getStatusCode().value());
    assertEquals(logo, req(path, HttpMethod.GET, null, adminToken).getBody().get("logo"));
    assertEquals(200, req(path, HttpMethod.PUT, Map.of("logo", ""), adminToken).getStatusCode().value());
    assertEquals("", req(path, HttpMethod.GET, null, memberToken).getBody().get("logo"));
  }

  @Test
  void multipleWorkspacesRequireSelectionAndRotateToken() {
    String a = slug(), b = slug();
    user(a, Role.ADMIN, PASSWORD);
    user(b, Role.ADMIN, PASSWORD);
    var data = login(null);
    assertEquals("", data.get("tenant"));
    assertEquals(
        403, req("/auth/me", HttpMethod.GET, null, credential(data)).getStatusCode().value());
    List<Map> choices = (List<Map>) data.get("workspaces");
    assertEquals(2, choices.size());
    var selected =
        req(
            "/saas/select",
            HttpMethod.POST,
            Map.of("membershipId", choices.getFirst().get("id")),
            credential(data));
    assertEquals(200, selected.getStatusCode().value());
    assertEquals(
        401, req("/saas/account", HttpMethod.GET, null, credential(data)).getStatusCode().value());
    assertEquals(
        200,
        req("/auth/me", HttpMethod.GET, null, credential(selected.getBody()))
            .getStatusCode()
            .value());
  }

  @Test
  void forgedMembershipRejected() {
    user(slug(), Role.ADMIN, PASSWORD);
    var data = login(null);
    assertEquals(
        403,
        req(
                "/saas/select",
                HttpMethod.POST,
                Map.of("membershipId", UUID.randomUUID()),
                credential(data))
            .getStatusCode()
            .value());
  }

  @Test
  void emailAloneDoesNotLinkIndependentLegacyPassword() {
    user(slug(), Role.ADMIN, PASSWORD);
    user(slug(), Role.ADMIN, "Different-password-987");
    assertEquals(1, ((List) login(null).get("workspaces")).size());
  }

  @Test
  void tenantHeaderCannotOverrideSession() {
    String a = slug(), b = slug();
    user(a, Role.ADMIN, PASSWORD);
    user(b, Role.ADMIN, PASSWORD);
    String token = credential(login(a));
    HttpHeaders h = new HttpHeaders();
    h.set("Authorization", token);
    h.set("X-WHACRI-Tenant", b);
    assertEquals(
        403,
        http.exchange("/auth/me", HttpMethod.GET, new HttpEntity<>(h), Map.class)
            .getStatusCode()
            .value());
  }

  @Test
  void suspensionRevokesExistingSession() {
    String a = slug();
    Usuario u = user(a, Role.ADMIN, PASSWORD);
    String token = credential(login(a));
    var c = companies.findById(u.getEmpresa().getId()).orElseThrow();
    c.setAtiva(false);
    companies.save(c);
    assertEquals(401, req("/auth/me", HttpMethod.GET, null, token).getStatusCode().value());
  }

  @Test
  void rolesAndPlatformBoundaryEnforced() {
    user(slug(), Role.USUARIO, PASSWORD);
    String token = credential(login(null));
    assertEquals(
        403, req("/platform/tenants", HttpMethod.GET, null, token).getStatusCode().value());
    assertEquals(403, req("/usuarios", HttpMethod.POST, Map.of(), token).getStatusCode().value());
    assertEquals(
        403,
        req("/saas/workspace", HttpMethod.PATCH, Map.of("name", "Ataque"), token)
            .getStatusCode()
            .value());
  }

  @Test
  void localPasswordChangeDoesNotAllowGlobalSessionToBypass() {
    Usuario u = user(slug(), Role.ADMIN, PASSWORD);
    String token = credential(login(null));
    u.setSenha(encoder.encode("Other-new-password-123"));
    users.save(u);
    assertEquals(401, req("/auth/me", HttpMethod.GET, null, token).getStatusCode().value());
    assertEquals(
        401,
        req(
                "/public/saas/accounts/login",
                HttpMethod.POST,
                Map.of("email", email, "password", PASSWORD),
                null)
            .getStatusCode()
            .value());
  }

  @Test
  void logoutActuallyRevokesBearer() {
    user(slug(), Role.ADMIN, PASSWORD);
    String token = credential(login(null));
    assertEquals(
        200, req("/saas/logout", HttpMethod.POST, Map.of(), token).getStatusCode().value());
    assertEquals(401, req("/auth/me", HttpMethod.GET, null, token).getStatusCode().value());
  }

  @Test
  void deletingAnUnusedLegacyUserAlsoRevokesMembershipAndSession() {
    Usuario u=user(slug(),Role.TECNICO,PASSWORD);
    String token=credential(login(null));
    users.deleteById(u.getId());
    assertTrue(memberships.findByUsuarioId(u.getId()).isEmpty());
    assertEquals(401,req("/auth/me",HttpMethod.GET,null,token).getStatusCode().value());
  }

  @Test
  void unavailableDatabaseReturnsSafe503AndDoesNotSendEmail() {
    doThrow(new org.springframework.dao.DataAccessResourceFailureException("private-database-details"))
        .when(companies).findBySlugIgnoreCase(anyString());
    var response=req("/public/saas/accounts/signup",HttpMethod.POST,
        Map.of("company","Empresa","name","Admin","email",email,"password",PASSWORD,"slug",slug()),null);
    assertEquals(503,response.getStatusCode().value());
    assertFalse(response.getBody().toString().contains("private-database-details"));
    verify(mail,never()).send(anyString(),anyString(),anyString());
  }

  @Test
  void duplicateSlugAndEmailReturnConflictWithoutAnotherCompany() {
    String tenant=slug();
    var original=Map.of("company","FERRAGENS NEGRAO COMERCIAL LTDA","name","negrao","email",email,"password",PASSWORD,"slug",tenant);
    assertEquals(201,req("/public/saas/accounts/signup",HttpMethod.POST,original,null).getStatusCode().value());
    long count=companies.count();
    assertEquals(409,req("/public/saas/accounts/signup",HttpMethod.POST,original,null).getStatusCode().value());
    var duplicateEmail=new HashMap<String,String>(original);duplicateEmail.put("slug",slug());duplicateEmail.put("password","Other-valid-password-123");
    assertEquals(409,req("/public/saas/accounts/signup",HttpMethod.POST,duplicateEmail,null).getStatusCode().value());
    assertEquals(count,companies.count());
  }

  @Test
  void invalidSignupDoesNotRequireAnAvailableMailService() {
    doThrow(new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_NOT_CONFIGURED)).when(mail).requireConfigured();
    var body=Map.of("company","Empresa","name","Admin","email",email,"password",PASSWORD,"slug","INVALID SLUG");
    assertEquals(400,req("/public/saas/accounts/signup",HttpMethod.POST,body,null).getStatusCode().value());
    verify(mail,never()).requireConfigured();
  }

  @Test
  void missingMailConfigurationReturnsActionableCodeWithoutCreatingCompany() {
    String tenant=slug();
    doThrow(new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_NOT_CONFIGURED))
        .when(mail).requireConfigured();
    var response=req("/public/saas/accounts/signup",HttpMethod.POST,
        Map.of("company","Empresa","name","Admin","email",email,"password",PASSWORD,"slug",tenant),null);
    assertEquals(503,response.getStatusCode().value());
    assertEquals("ACCOUNT_EMAIL_NOT_CONFIGURED",response.getBody().get("code"));
    assertFalse(companies.findBySlugIgnoreCase(tenant).isPresent());
    assertTrue(accounts.findByEmail(email).isEmpty());
    verify(mail,never()).send(anyString(),anyString(),anyString());
  }

  @Test
  void failedMailDeliveryRollsBackCompanyAndReturnsDeliveryCode() {
    String tenant=slug();
    doThrow(new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_DELIVERY_FAILED))
        .when(mail).send(eq(email),eq("VERIFY"),anyString());
    var response=req("/public/saas/accounts/signup",HttpMethod.POST,
        Map.of("company","Empresa","name","Admin","email",email,"password",PASSWORD,"slug",tenant),null);
    assertEquals(503,response.getStatusCode().value());
    assertEquals("ACCOUNT_EMAIL_DELIVERY_FAILED",response.getBody().get("code"));
    assertFalse(companies.findBySlugIgnoreCase(tenant).isPresent());
    assertTrue(accounts.findByEmail(email).isEmpty());
  }

  @Test
  void signupRequiresVerificationAndOneTimeResetRevokesSessions() {
    String tenant = slug();
    var signup =
        req(
            "/public/saas/accounts/signup",
            HttpMethod.POST,
            Map.of(
                "company",
                "Empresa",
                "name",
                "Admin",
                "email",
                email,
                "password",
                PASSWORD,
                "slug",
                tenant),
            null);
    assertEquals(201, signup.getStatusCode().value());
    var createdCompany=companies.findBySlugIgnoreCase(tenant).orElseThrow();
    var createdUser=users.findByEmailIgnoreCase(email).getFirst();
    assertEquals(createdCompany.getId(),createdUser.getEmpresa().getId());
    assertEquals(Role.ADMIN,createdUser.getRole());
    assertFalse(createdCompany.isAtiva());
    assertFalse(signup.getBody().containsKey("token"));
    assertEquals(
        401,
        req(
                "/public/saas/accounts/login",
                HttpMethod.POST,
                Map.of("email", email, "password", PASSWORD),
                null)
            .getStatusCode()
            .value());
    ArgumentCaptor<String> capture = ArgumentCaptor.forClass(String.class);
    verify(mail).send(eq(email), eq("VERIFY"), capture.capture());
    String verification = capture.getValue();
    assertEquals(
        200,
        req("/public/saas/accounts/verify", HttpMethod.POST, Map.of("token", verification), null)
            .getStatusCode()
            .value());
    assertEquals(
        400,
        req("/public/saas/accounts/verify", HttpMethod.POST, Map.of("token", verification), null)
            .getStatusCode()
            .value());
    String auth = credential(login(null));
    var response =
        req("/public/saas/accounts/forgot", HttpMethod.POST, Map.of("email", email), null);
    assertEquals(200, response.getStatusCode().value());
    verify(mail).send(eq(email), eq("RESET"), capture.capture());
    String reset = capture.getValue();
    assertEquals(
        200,
        req(
                "/public/saas/accounts/reset",
                HttpMethod.POST,
                Map.of("token", reset, "password", "Changed-password-567"),
                null)
            .getStatusCode()
            .value());
    assertEquals(
        400,
        req(
                "/public/saas/accounts/reset",
                HttpMethod.POST,
                Map.of("token", reset, "password", "Changed-password-567"),
                null)
            .getStatusCode()
            .value());
    assertEquals(401, req("/auth/me", HttpMethod.GET, null, auth).getStatusCode().value());
    assertEquals(
        200,
        req(
                "/public/saas/accounts/login",
                HttpMethod.POST,
                Map.of("email", email, "password", "Changed-password-567"),
                null)
            .getStatusCode()
            .value());
  }

  @Test
  void forgotDoesNotEnumerate() {
    var a = req("/public/saas/accounts/forgot", HttpMethod.POST, Map.of("email", email), null);
    var b =
        req(
            "/public/saas/accounts/forgot",
            HttpMethod.POST,
            Map.of("email", "missing@example.com"),
            null);
    assertEquals(a.getBody(), b.getBody());
  }

  @Test
  void userCanRecoverBeforeFirstLoginWithoutChangingAnotherCompany() {
    String ownSlug=slug();
    Usuario own=user(ownSlug,Role.USUARIO,PASSWORD);
    String originalEmail=email;
    email=UUID.randomUUID()+"@example.com";
    Usuario other=user(slug(),Role.USUARIO,PASSWORD);
    String otherHash=other.getSenha();
    var response=req("/public/saas/accounts/forgot",HttpMethod.POST,Map.of("email",originalEmail),null);
    assertEquals(200,response.getStatusCode().value());
    assertTrue(accounts.findByEmail(originalEmail).isEmpty()); // requesting a link grants no access
    var capture=ArgumentCaptor.forClass(String.class);
    verify(mail).send(eq(originalEmail),eq("RESET"),capture.capture());
    String token=capture.getValue();
    assertFalse(response.getBody().containsKey("token"));
    assertEquals(200,req("/public/saas/accounts/reset",HttpMethod.POST,Map.of("token",token,"password","Recovered-user-123"),null).getStatusCode().value());
    assertTrue(encoder.matches("Recovered-user-123",users.findById(own.getId()).orElseThrow().getSenha()));
    assertEquals(otherHash,users.findById(other.getId()).orElseThrow().getSenha());
    assertEquals(400,req("/public/saas/accounts/reset",HttpMethod.POST,Map.of("token",token,"password","Another-user-123"),null).getStatusCode().value());
    assertEquals(200,req("/public/saas/accounts/login",HttpMethod.POST,Map.of("email",originalEmail,"password","Recovered-user-123","tenant",ownSlug),null).getStatusCode().value());
  }

  @Test
  void oldRecoveryCannotOverrideAnAdministratorPasswordChange() {
    Usuario user=user(slug(),Role.USUARIO,PASSWORD);
    req("/public/saas/accounts/forgot",HttpMethod.POST,Map.of("email",email),null);
    var capture=ArgumentCaptor.forClass(String.class);verify(mail).send(eq(email),eq("RESET"),capture.capture());
    user.setSenha(encoder.encode("Admin-updated-123"));users.save(user);
    assertEquals(400,req("/public/saas/accounts/reset",HttpMethod.POST,Map.of("token",capture.getValue(),"password","Stale-reset-123"),null).getStatusCode().value());
  }

  @Test
  void disabledUserDoesNotReceiveRecovery() {
    Usuario user=user(slug(),Role.USUARIO,PASSWORD);user.setAtivo(false);users.save(user);
    assertEquals(200,req("/public/saas/accounts/forgot",HttpMethod.POST,Map.of("email",email),null).getStatusCode().value());
    verify(mail,never()).send(eq(email),eq("RESET"),anyString());
  }

  @Test
  void platformIdentityCannotEnterTenantData() {
    Account a = new Account();
    a.setEmail(email);
    a.setName("Platform");
    a.setPasswordHash(encoder.encode(PASSWORD));
    a.setVerified(true);
    a.setPlatformAdmin(true);
    accounts.save(a);
    String token = credential(login(null));
    HttpHeaders h = new HttpHeaders();
    h.set("Authorization", token);
    assertEquals(
        200,
        http.exchange("/platform/tenants", HttpMethod.GET, new HttpEntity<>(h), List.class)
            .getStatusCode()
            .value());
    assertEquals(403, req("/chamados/1", HttpMethod.GET, null, token).getStatusCode().value());
  }
}
