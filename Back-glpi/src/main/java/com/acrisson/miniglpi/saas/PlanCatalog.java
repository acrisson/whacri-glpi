package com.acrisson.miniglpi.saas;

import java.util.*;

/** Entitlements are centralized. Existing customers retain their existing functionality. */
public final class PlanCatalog {
  private PlanCatalog() {}

  public record Plan(String code, String name, Set<String> features) {}

  private static final Set<String> CURRENT =
      Set.of("TICKETS", "USERS", "INVENTORY", "REPORTS", "WORKFLOWS", "OMNICHANNEL");

  public static List<Plan> plans() {
    return List.of(
        new Plan("TRIAL", "Avaliação", CURRENT),
        new Plan("BASIC", "Essencial", CURRENT),
        new Plan("PRO", "Profissional", CURRENT),
        new Plan("BUSINESS", "Empresarial", CURRENT));
  }

  public static Set<String> features(String plan) {
    if ("LEGACY".equals(plan)) return CURRENT;
    return plans().stream()
        .filter(p -> p.code().equals(plan))
        .findFirst()
        .orElseThrow(() -> new IllegalArgumentException("Plano inválido"))
        .features();
  }

  public static boolean has(TenantProfile tenant, String feature) {
    return features(tenant.getPlan()).contains(feature);
  }
}
