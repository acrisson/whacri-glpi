package com.acrisson.miniglpi.tenant;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class TenantDatabaseSecretsTest {
  private final TenantDatabaseSecrets secrets = new TenantDatabaseSecrets(java.util.Base64.getEncoder().encodeToString(new byte[32]));
  @Test void roundTripAndRandomIv() {
    String first = secrets.encrypt("empresa-a", "password");
    assertEquals("password", secrets.decrypt("empresa-a", first));
    assertNotEquals(first, secrets.encrypt("empresa-a", "password"));
    assertFalse(first.contains("password"));
  }
  @Test void cannotMoveCredentialToAnotherCompany() {
    String encrypted = secrets.encrypt("empresa-a", "password");
    assertThrows(IllegalStateException.class, () -> secrets.decrypt("empresa-b", encrypted));
  }
  @Test void rejectsPlaintextAndMissingKey() {
    assertThrows(IllegalStateException.class, () -> secrets.decrypt("empresa-a", "plaintext"));
    assertThrows(IllegalStateException.class, () -> new TenantDatabaseSecrets("").requireConfigured());
  }
}
