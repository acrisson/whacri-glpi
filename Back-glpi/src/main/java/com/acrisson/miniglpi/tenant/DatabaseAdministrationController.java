package com.acrisson.miniglpi.tenant;

import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class DatabaseAdministrationController {
  private final TenantDatabases databases;
  @GetMapping("/saas/workspace/database")
  public Object current(Authentication auth) {
    if (auth.getAuthorities().stream().noneMatch(a -> a.getAuthority().equals("ROLE_ADMIN")))
      throw new AccessDeniedException("Somente o administrador pode consultar o banco da empresa.");
    if (!databases.enabled()) return Map.of("mode", "SHARED", "isolated", false);
    return databases.status(TenantContext.require().getSlug());
  }
  @GetMapping("/platform/databases")
  public Object list() {
    if (!databases.enabled()) return List.of();
    return databases.slugs().stream().map(databases::status).toList();
  }
}
