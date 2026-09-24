package com.acrisson.miniglpi.saas;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Public error codes; SMTP responses and credentials must never reach the browser. */
public class AccountMailException extends ResponseStatusException {
  public enum Failure {
    ACCOUNT_EMAIL_NOT_CONFIGURED,
    ACCOUNT_EMAIL_DELIVERY_FAILED
  }

  private final Failure failure;

  public AccountMailException(Failure failure) {
    super(HttpStatus.SERVICE_UNAVAILABLE,
        failure == Failure.ACCOUNT_EMAIL_NOT_CONFIGURED
            ? "O envio de e-mail ainda não foi configurado. Entre em contato com o responsável pela instalação."
            : "Não foi possível enviar o e-mail agora. Entre em contato com o suporte se o problema continuar.");
    this.failure = failure;
  }

  public String code() { return failure.name(); }
}
