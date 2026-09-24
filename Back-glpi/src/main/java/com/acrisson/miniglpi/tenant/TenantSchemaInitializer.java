package com.acrisson.miniglpi.tenant;
import org.springframework.boot.*;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import lombok.RequiredArgsConstructor;
@Component @Order(-100) @RequiredArgsConstructor
public class TenantSchemaInitializer implements ApplicationRunner {
  private final TenantDatabases databases;
  private final TenantDatabaseProvisioner provisioner;
  public void run(ApplicationArguments args) {
    if (databases.enabled()) for (String slug : databases.slugs()) provisioner.initializeSchema(slug);
  }
}
