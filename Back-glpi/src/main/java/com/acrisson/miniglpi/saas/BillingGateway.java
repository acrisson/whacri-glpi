package com.acrisson.miniglpi.saas;

import java.net.URI;
import java.util.UUID;

/** Integration contract only: no provider is configured or represented as operational. */
public interface BillingGateway {
  record Checkout(UUID tenantId, String planCode, URI returnUrl, String idempotencyKey) {}

  URI createCheckout(Checkout request);

  void verifyAndHandleWebhook(byte[] originalBody, String signature);
}
