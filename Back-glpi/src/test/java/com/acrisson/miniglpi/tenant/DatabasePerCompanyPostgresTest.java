package com.acrisson.miniglpi.tenant;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import static org.junit.jupiter.api.Assertions.*;

/** Opt-in: only a disposable PostgreSQL database named whacri_test_* may be used. */
@EnabledIfEnvironmentVariable(named="WHACRI_TEST_PG_URL", matches="jdbc:postgresql://[^/]+/whacri_test_[a-z0-9_]+")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "spring.config.import=", "spring.datasource.driver-class-name=org.postgresql.Driver",
    "spring.jpa.hibernate.ddl-auto=update", "app.tenancy.database-per-company=true",
    "app.bootstrap-admin.enabled=false", "app.saas.platform-email=", "app.saas.platform-password=",
    "app.saas.provisioning-key=postgres-isolation-test-key-1234567890"})
class DatabasePerCompanyPostgresTest {
  @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
    p.add("spring.datasource.url", () -> System.getenv("WHACRI_TEST_PG_URL"));
    p.add("spring.datasource.username", () -> System.getenv("WHACRI_TEST_PG_USER"));
    p.add("spring.datasource.password", () -> System.getenv("WHACRI_TEST_PG_PASSWORD"));
    p.add("app.tenancy.encryption-key", () -> Base64.getEncoder().encodeToString(new byte[32]));
  }
  @Autowired TestRestTemplate http;
  @Autowired TenantDatabases databases;
  @Autowired TenantDatabaseSecrets secrets;

  @Test void newCompaniesGetDifferentDatabasesAndCannotCrossRead() throws Exception {
    String suffix = UUID.randomUUID().toString().substring(0,8);
    String first="test-a-"+suffix, second="test-b-"+suffix;
    for (String slug: List.of(first,second)) {
      HttpHeaders headers=new HttpHeaders(); headers.setContentType(MediaType.APPLICATION_JSON);
      headers.set("X-WHACRI-Provisioning-Key","postgres-isolation-test-key-1234567890");
      var body=Map.of("empresaNome",slug,"slug",slug,"administradorNome","Admin",
          "administradorEmail","admin@example.com","senha","Isolation-test-123");
      var result=http.exchange("/public/saas/empresas",HttpMethod.POST,new HttpEntity<>(body,headers),Map.class);
      assertEquals(201,result.getStatusCode().value(),String.valueOf(result.getBody()));
      assertTrue(databases.ready(slug));
      assertEquals(true,databases.status(slug).get("isolated"));
      assertEquals(List.of(slug),new JdbcTemplate(databases.database(slug)).queryForList("SELECT slug FROM omni_empresas",String.class));
      HttpHeaders loginHeaders=new HttpHeaders(); loginHeaders.setContentType(MediaType.APPLICATION_JSON);
      var login=http.exchange("/public/saas/accounts/login",HttpMethod.POST,new HttpEntity<>(Map.of("email","admin@example.com","password","Isolation-test-123","tenant",slug),loginHeaders),Map.class);
      assertEquals(200,login.getStatusCode().value(),String.valueOf(login.getBody()));
      String credential=(String)login.getBody().get("credential");
      loginHeaders.set("Authorization",credential);loginHeaders.set("X-WHACRI-Tenant",slug.equals(first)?second:first);
      // Before the second company exists this also fails closed instead of using the control DB.
      assertEquals(401,http.exchange("/chamados",HttpMethod.GET,new HttpEntity<>(loginHeaders),String.class).getStatusCode().value());
    }
    assertNotEquals(databases.status(first).get("database"),databases.status(second).get("database"));
    assertEquals(0L,databases.catalog().queryForObject("SELECT count(*) FROM omni_empresas",Long.class));
    var row=databases.catalog().queryForMap("SELECT * FROM whacri_database_catalog WHERE slug=?",first);
    String password=secrets.decrypt(first,(String)row.get("database_password"));
    assertTrue(((String)row.get("database_password")).startsWith("v1:"));
    var denied=assertThrows(java.sql.SQLException.class,()-> java.sql.DriverManager.getConnection(
        databases.url((String)databases.status(second).get("database")),(String)row.get("database_user"),password));
    assertEquals("42501",denied.getSQLState());
  }
}
