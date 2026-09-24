package com.acrisson.miniglpi.tenant;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** The catalog never stores plaintext database passwords. Keep the key outside PostgreSQL. */
@Component
public class TenantDatabaseSecrets {
  private final byte[] key;
  public TenantDatabaseSecrets(@Value("${app.tenancy.encryption-key:}") String configured) {
    try { key = configured.isBlank() ? new byte[0] : Base64.getDecoder().decode(configured); }
    catch (IllegalArgumentException e) { throw new IllegalStateException("Chave dos bancos inválida: use 32 bytes em Base64."); }
    if (key.length != 0 && key.length != 32) throw new IllegalStateException("Chave dos bancos deve conter 32 bytes.");
  }
  public void requireConfigured() {
    if (key.length != 32) throw new IllegalStateException("Configure TENANT_DATABASE_ENCRYPTION_KEY antes de ativar bancos por empresa.");
  }
  public String encrypt(String slug, String password) {
    requireConfigured();
    try {
      byte[] iv = new byte[12]; new SecureRandom().nextBytes(iv);
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
      cipher.updateAAD(slug.getBytes(StandardCharsets.UTF_8));
      return "v1:" + Base64.getEncoder().encodeToString(iv) + ":"
          + Base64.getEncoder().encodeToString(cipher.doFinal(password.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException("Falha ao proteger credencial do banco.", e); }
  }
  public String decrypt(String slug, String encrypted) {
    requireConfigured();
    try {
      String[] parts = encrypted.split(":");
      if (parts.length != 3 || !parts[0].equals("v1")) throw new IllegalArgumentException();
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, Base64.getDecoder().decode(parts[1])));
      cipher.updateAAD(slug.getBytes(StandardCharsets.UTF_8));
      return new String(cipher.doFinal(Base64.getDecoder().decode(parts[2])), StandardCharsets.UTF_8);
    } catch (java.security.GeneralSecurityException | IllegalArgumentException e) {
      throw new IllegalStateException("Credencial do banco inválida. Confira a chave e a migração do catálogo.");
    }
  }
}
