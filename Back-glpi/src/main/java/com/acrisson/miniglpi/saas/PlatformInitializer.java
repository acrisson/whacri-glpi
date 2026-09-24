package com.acrisson.miniglpi.saas;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** One-time operator bootstrap. No default password; never promotes an existing tenant account. */
@Component
@RequiredArgsConstructor
public class PlatformInitializer implements ApplicationRunner {
  private final AccountRepository accounts;
  private final PasswordEncoder encoder;
  private final com.acrisson.miniglpi.repository.UsuarioRepository users;

  @Value("${app.saas.platform-email:}")
  private String email;

  @Value("${app.saas.platform-password:}")
  private String password;

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (email.isBlank() && password.isBlank()) return;
    if (!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+") || password.length() < 16)
      throw new IllegalStateException(
          "Configure e-mail e senha de plataforma com pelo menos 16 caracteres.");
    com.acrisson.miniglpi.service.UsuarioService.validarSenha(password);
    var existing = accounts.findByEmail(email.trim().toLowerCase(java.util.Locale.ROOT));
    if (existing.isPresent()) {
      if (!existing.get().isPlatformAdmin())
        throw new IllegalStateException(
            "Use uma identidade exclusiva para a administração da plataforma.");
      return;
    }
    if (!users.findByEmailIgnoreCase(email.trim()).isEmpty())
      throw new IllegalStateException(
          "Use um e-mail exclusivo da plataforma, diferente dos usuários das empresas.");
    Account a = new Account();
    a.setEmail(email.trim().toLowerCase(java.util.Locale.ROOT));
    a.setName("Administrador da plataforma");
    a.setPasswordHash(encoder.encode(password));
    a.setVerified(true);
    a.setPlatformAdmin(true);
    accounts.save(a);
  }
}
