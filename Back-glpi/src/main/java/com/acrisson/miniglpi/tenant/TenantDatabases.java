package com.acrisson.miniglpi.tenant;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.sql.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The control database stores connection metadata only; application rows live in tenant databases. */
@Component
public class TenantDatabases {
  private final DataSource control;
  private final boolean enabled;
  private final String controlUrl;
  private final TenantDatabaseSecrets secrets;
  private final int poolSize;
  private final Map<String, HikariDataSource> pools = new ConcurrentHashMap<>();

  public TenantDatabases(@Qualifier("controlDataSource") DataSource control,
      @Value("${app.tenancy.database-per-company:false}") boolean enabled,
      @Value("${spring.datasource.url}") String controlUrl, TenantDatabaseSecrets secrets,
      @Value("${app.tenancy.pool-size:4}") int poolSize) {
    this.control = control; this.enabled = enabled; this.controlUrl = controlUrl;
    this.secrets = secrets; this.poolSize = poolSize;
    if (enabled) {
      secrets.requireConfigured();
      if (poolSize < 1 || poolSize > 32) throw new IllegalArgumentException("Pool por empresa deve ficar entre 1 e 32.");
      if (!controlUrl.startsWith("jdbc:postgresql://")) throw new IllegalStateException("Bancos por empresa exigem PostgreSQL.");
      var jdbc = new JdbcTemplate(control);
      if (jdbc.queryForObject("SELECT to_regclass('public.omni_empresas')::text", String.class) != null
          && jdbc.queryForObject("SELECT count(*) FROM omni_empresas", Long.class) > 0)
        throw new IllegalStateException("O banco central ainda contém empresas. Execute a migração antes de ativar DATABASE_PER_COMPANY.");
      new JdbcTemplate(control).execute("""
          CREATE TABLE IF NOT EXISTS whacri_database_catalog (
            slug varchar(100) PRIMARY KEY, database_name varchar(63) UNIQUE NOT NULL,
            database_user varchar(63) UNIQUE NOT NULL, database_password text NOT NULL,
            state varchar(20) NOT NULL, created_at timestamptz NOT NULL DEFAULT now())
          """);
    }
  }
  public boolean enabled() { return enabled; }
  public DataSource control() { return control; }
  public JdbcTemplate catalog() { return new JdbcTemplate(control); }
  public List<String> slugs() {
    return catalog().queryForList("SELECT slug FROM whacri_database_catalog WHERE state='READY' ORDER BY slug", String.class);
  }
  public boolean ready(String slug) {
    return Boolean.TRUE.equals(catalog().queryForObject("SELECT EXISTS(SELECT 1 FROM whacri_database_catalog WHERE slug=? AND state='READY')", Boolean.class, slug));
  }
  public String url(String database) {
    return controlUrl.replaceFirst("/[^/?]+(\\?.*)?$", "/" + database + "$1");
  }
  public DataSource database(String slug) {
    if (DatabaseScope.CONTROL.equals(slug)) return control;
    return pools.computeIfAbsent(slug, key -> {
      var rows = catalog().queryForList("SELECT * FROM whacri_database_catalog WHERE slug=? AND state IN ('READY','PROVISIONING','FAILED')", key);
      if (rows.size() != 1) throw new IllegalStateException("Banco da empresa indisponível.");
      var row = rows.getFirst();
      HikariDataSource ds = new HikariDataSource();
      ds.setJdbcUrl(url((String) row.get("database_name")));
      ds.setUsername((String) row.get("database_user"));
      ds.setPassword(secrets.decrypt(key, (String) row.get("database_password")));
      ds.setPoolName("tenant-" + key); ds.setMaximumPoolSize(poolSize); ds.setMinimumIdle(0);
      ds.setConnectionTimeout(5000); ds.setIdleTimeout(60000);
      return ds;
    });
  }
  public DataSource current() {
    if (!enabled || DatabaseScope.current() == null) return control;
    return database(DatabaseScope.current());
  }
  public List<String> locations() {
    var all = new ArrayList<String>(); all.add(DatabaseScope.CONTROL); all.addAll(slugs()); return all;
  }
  public String tokenLocation(String table, String hash) {
    if (!Set.of("saas_access_session", "saas_action_token", "saas_user_recovery_token").contains(table)) throw new IllegalArgumentException();
    String found = null;
    for (String slug : locations()) {
      var count = new JdbcTemplate(database(slug)).queryForObject("SELECT count(*) FROM " + table + " WHERE token_hash=?", Long.class, hash);
      if (count != null && count > 0) {
        if (found != null) throw new IllegalStateException("Token duplicado entre bancos. Entre novamente.");
        found = slug;
      }
    }
    return found;
  }
  public Map<String, Object> status(String slug) {
    var jdbc = new JdbcTemplate(database(slug));
    var result = new LinkedHashMap<String, Object>();
    result.put("mode", "DATABASE_PER_COMPANY");
    result.put("database", jdbc.queryForObject("SELECT current_database()", String.class));
    result.put("company", slug);
    result.put("users", jdbc.queryForObject("SELECT count(*) FROM usuario", Long.class));
    result.put("tickets", jdbc.queryForObject("SELECT count(*) FROM chamado", Long.class));
    result.put("contacts", jdbc.queryForObject("SELECT count(*) FROM omni_contatos", Long.class));
    result.put("isolated", Boolean.TRUE.equals(jdbc.queryForObject(
        "SELECT count(*)=1 AND bool_and(slug=?) FROM omni_empresas", Boolean.class, slug)));
    return result;
  }
  @PreDestroy public void close() { pools.values().forEach(HikariDataSource::close); }
}
