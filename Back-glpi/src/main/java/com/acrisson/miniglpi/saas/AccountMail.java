package com.acrisson.miniglpi.saas;

import java.net.URI;
import java.nio.file.*;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/** Delivers only to configured SMTP, or a private file outbox in the explicit dev profile. */
@Service
public class AccountMail {
  private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(AccountMail.class);
  private final JavaMailSender sender;
  private final Environment environment;

  @Value("${app.saas.mail-mode:disabled}")
  private String mode;

  @Value("${app.saas.public-url:http://127.0.0.1:3000}")
  private String publicUrl;

  @Value("${app.saas.mail-from:}")
  private String from;

  @Value("${app.saas.dev-outbox:.private/saas-mail}")
  private String outbox;

  public AccountMail(JavaMailSender sender, Environment environment) {
    this.sender = sender;
    this.environment = environment;
  }

  public void requireConfigured() {
    var profiles = java.util.Arrays.asList(environment.getActiveProfiles());
    boolean development =
        profiles.contains("dev") && !profiles.contains("prod") && !profiles.contains("production");
    URI uri;
    try { uri=URI.create(publicUrl); }
    catch (IllegalArgumentException e) { throw unavailable(); }
    boolean local = "localhost".equals(uri.getHost()) || "127.0.0.1".equals(uri.getHost());
    if (mode.equals("file") && development && local) return;
    boolean credentials = !environment.getProperty("spring.mail.properties.mail.smtp.auth", Boolean.class, true)
        || (!environment.getProperty("spring.mail.username", "").isBlank()
            && !environment.getProperty("spring.mail.password", "").isBlank());
    boolean validUrl = uri.getHost()!=null && uri.getUserInfo()==null && uri.getQuery()==null && uri.getFragment()==null
        && ("https".equals(uri.getScheme()) || development && local && "http".equals(uri.getScheme()));
    if (mode.equals("smtp") && !from.isBlank() && !from.contains("\n") && !from.contains("\r")
        && !environment.getProperty("spring.mail.host", "").isBlank() && credentials && validUrl) return;
    throw unavailable();
  }

  private AccountMailException unavailable() {
    return new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_NOT_CONFIGURED);
  }

  public void send(String email, String purpose, String token) {
    requireConfigured();
    String title =
        purpose.equals("VERIFY") ? "Confirme seu ambiente WHACRI" : "Redefina sua senha WHACRI";
    String route = purpose.equals("VERIFY") ? "/verificar-email" : "/redefinir-senha";
    String text =
        title
            + "\n\n"
            + publicUrl.replaceAll("/+$", "")
            + route
            + "#token="
            + token
            + "\n\nSe não solicitou esta ação, ignore esta mensagem.";
    String company = com.acrisson.miniglpi.tenant.DatabaseScope.current();
    if (company != null && !company.equals(com.acrisson.miniglpi.tenant.DatabaseScope.CONTROL))
      text = "Ambiente: " + company + "\n\n" + text;
    if (mode.equals("file")) {
      try {
        Path directory = Path.of(outbox).toAbsolutePath().normalize();
        Files.createDirectories(directory);
        Files.writeString(
            directory.resolve(UUID.randomUUID() + ".txt"),
            "Para: " + email + "\n" + text,
            StandardOpenOption.CREATE_NEW);
      } catch (java.io.IOException ex) {
        throw new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_DELIVERY_FAILED);
      }
    } else {
      SimpleMailMessage mail = new SimpleMailMessage();
      mail.setFrom(from);
      mail.setTo(email);
      mail.setSubject(title);
      mail.setText(text);
      long started=System.nanoTime();
      try { sender.send(mail); log.info("event=account_mail_sent purpose={} durationMs={}",purpose,(System.nanoTime()-started)/1_000_000); }
      catch (org.springframework.mail.MailException ex) {
        log.warn("event=account_mail_failed purpose={} failureType={} durationMs={}",purpose,ex.getClass().getSimpleName(),(System.nanoTime()-started)/1_000_000);
        throw new AccountMailException(AccountMailException.Failure.ACCOUNT_EMAIL_DELIVERY_FAILED);
      }
    }
  }
}
