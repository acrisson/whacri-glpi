package com.acrisson.miniglpi.tenant;

import jakarta.persistence.EntityManagerFactory;
import java.security.SecureRandom;
import java.sql.*;
import java.util.*;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.springframework.stereotype.Component;

@Component
public class TenantDatabaseProvisioner {
  private final TenantDatabases databases;
  private final EntityManagerFactory emf;
  private final TenantDatabaseSecrets secrets;
  @org.springframework.beans.factory.annotation.Value("${app.tenancy.schema-mode:validate}")
  private String schemaMode;
  public TenantDatabaseProvisioner(TenantDatabases databases, EntityManagerFactory emf, TenantDatabaseSecrets secrets) { this.databases = databases; this.emf = emf; this.secrets = secrets; }
  public void initializeSchema(String slug) {
    if (!Set.of("validate", "update").contains(schemaMode)) throw new IllegalStateException("TENANT_SCHEMA_MODE deve ser validate ou update.");
    applySchema(slug, schemaMode);
  }
  private void applySchema(String slug, String mode) {
    var settings = new HashMap<String, Object>(emf.getProperties());
    settings.remove("jakarta.persistence.nonJtaDataSource");
    settings.put("hibernate.connection.datasource", databases.database(slug));
    settings.put("hibernate.hbm2ddl.auto", mode);
    settings.put("hibernate.hbm2ddl.halt_on_error", true);
    settings.put("hibernate.cache.use_second_level_cache", false);
    var registry = new StandardServiceRegistryBuilder().applySettings(settings).build();
    try {
      var sources = new MetadataSources(registry);
      emf.getMetamodel().getManagedTypes().forEach(type -> sources.addAnnotatedClass(type.getJavaType()));
      try (var factory = sources.buildMetadata().buildSessionFactory()) { /* apply the same mappings in this database */ }
    } finally { StandardServiceRegistryBuilder.destroy(registry); }
  }

  /** Database/role identifiers are generated internally; never interpolate user supplied SQL identifiers. */
  public synchronized void create(String slug, Runnable populate) {
    if (!slug.matches("[a-z0-9][a-z0-9-]{1,62}")) throw new IllegalArgumentException("Identificador de empresa inválido.");
    try (var connection = databases.control().getConnection()) {
      try (var lock = connection.prepareStatement("SELECT pg_advisory_lock(hashtext(?))")) { lock.setString(1, "whacri-create-" + slug); lock.execute(); }
      try {
        var existing=databases.catalog().queryForList("SELECT state FROM whacri_database_catalog WHERE slug=?", slug);
        if (!existing.isEmpty()) {
          if (!"FAILED".equals(existing.getFirst().get("state"))) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"Este endereço já está em uso.");
          var jdbc=new org.springframework.jdbc.core.JdbcTemplate(databases.database(slug));
          Long rows=jdbc.queryForObject("SELECT (SELECT count(*) FROM omni_empresas)+(SELECT count(*) FROM usuario)+(SELECT count(*) FROM saas_account)",Long.class);
          if (rows==null || rows!=0) throw new IllegalArgumentException("Este cadastro precisa ser verificado pelo suporte.");
          databases.catalog().update("UPDATE whacri_database_catalog SET state='PROVISIONING' WHERE slug=?",slug);
          populate(slug,populate);
          return;
        }
        String name = "whacri_" + UUID.randomUUID().toString().replace("-", "");
        byte[] secret = new byte[32]; new SecureRandom().nextBytes(secret);
        String password = HexFormat.of().formatHex(secret);
        try (var statement = connection.createStatement()) {
          statement.execute("CREATE ROLE " + name + " LOGIN PASSWORD '" + password + "' NOSUPERUSER NOCREATEDB NOCREATEROLE");
          statement.execute("CREATE DATABASE " + name + " OWNER " + name + " TEMPLATE template0");
          statement.execute("REVOKE ALL ON DATABASE " + name + " FROM PUBLIC");
        }
        databases.catalog().update("INSERT INTO whacri_database_catalog(slug,database_name,database_user,database_password,state) VALUES (?,?,?,?,'PROVISIONING')", slug, name, name, secrets.encrypt(slug, password));
        populate(slug,populate);
      } finally {
        try (var unlock = connection.prepareStatement("SELECT pg_advisory_unlock(hashtext(?))")) { unlock.setString(1, "whacri-create-" + slug); unlock.execute(); }
      }
    } catch (SQLException e) { throw new IllegalStateException("Não foi possível provisionar o banco da empresa.", e); }
  }

  private void populate(String slug,Runnable populate) {
    try {
      applySchema(slug, "update");
      try (var scope=DatabaseScope.use(slug)) { populate.run(); }
      databases.catalog().update("UPDATE whacri_database_catalog SET state='READY' WHERE slug=?",slug);
    } catch (RuntimeException e) {
      databases.catalog().update("UPDATE whacri_database_catalog SET state='FAILED' WHERE slug=?",slug);
      throw e;
    }
  }
}
