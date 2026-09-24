package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.OmnichannelDtos.IntegracaoResponse;
import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupCompleteRequest;
import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupConfigResponse;
import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupResult;
import com.acrisson.miniglpi.model.CanalIntegracao;
import com.acrisson.miniglpi.model.CanalTipo;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.model.IntegracaoStatus;
import com.acrisson.miniglpi.repository.CanalIntegracaoRepository;
import com.acrisson.miniglpi.tenant.TenantContext;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;

@Service
public class MetaEmbeddedSignupService {
    private final CanalIntegracaoRepository integracaoRepository;
    private final OmnichannelIntegrationService integrationService;
    private final OmnichannelSecretService secretService;
    private final RestClient graphClient = RestClient.builder().baseUrl("https://graph.facebook.com").build();

    @Value("${app.meta.embedded-signup.app-id:}")
    private String appId;

    @Value("${app.meta.embedded-signup.app-secret:}")
    private String appSecret;

    @Value("${app.meta.embedded-signup.configuration-id:}")
    private String configurationId;

    @Value("${app.meta.embedded-signup.graph-version:v24.0}")
    private String graphVersion;

    @Value("${app.meta.embedded-signup.session-info-version:3}")
    private String sessionInfoVersion;

    @Value("${app.meta.embedded-signup.solution-id:}")
    private String solutionId;

    @Value("${app.omnichannel.public-base-url:https://whacri.com}")
    private String publicBaseUrl;

    public MetaEmbeddedSignupService(
            CanalIntegracaoRepository integracaoRepository,
            OmnichannelIntegrationService integrationService,
            OmnichannelSecretService secretService
    ) {
        this.integracaoRepository = integracaoRepository;
        this.integrationService = integrationService;
        this.secretService = secretService;
    }

    public MetaEmbeddedSignupConfigResponse config() {
        boolean enabled = notBlank(appId) && notBlank(appSecret) && notBlank(configurationId)
                && normalizedGraphVersion().matches("v[0-9]+\\.[0-9]+");
        return new MetaEmbeddedSignupConfigResponse(
                enabled,
                enabled ? appId.trim() : "",
                enabled ? configurationId.trim() : "",
                normalizedGraphVersion(),
                normalizedSessionInfoVersion(),
                notBlank(solutionId) ? solutionId.trim() : ""
        );
    }

    public MetaEmbeddedSignupResult complete(MetaEmbeddedSignupCompleteRequest request) {
        ensureConfigured();
        EmpresaOmnichannel empresa = TenantContext.require();

        String accessToken;
        long expiresIn;
        PhoneNumberData phone;
        try {
            JsonNode tokenResponse = exchangeCode(request.code().trim());
            accessToken = requiredText(tokenResponse, "access_token", "A Meta não retornou o token de acesso");
            expiresIn = tokenResponse.path("expires_in").asLong(0);
            phone = fetchAndValidatePhone(request.wabaId(), request.phoneNumberId(), accessToken);
        } catch (RestClientException exception) {
            throw metaError("Não foi possível validar a autorização retornada pela Meta", exception);
        }

        CanalIntegracao integracao = integracaoRepository
                .findFirstByEmpresaIdAndTipoAndExternalAccountId(
                        empresa.getId(), CanalTipo.WHATSAPP, request.phoneNumberId())
                .orElseGet(() -> CanalIntegracao.builder()
                        .webhookToken(UUID.randomUUID().toString())
                        .status(IntegracaoStatus.RASCUNHO)
                        .build());

        integracao.setEmpresa(empresa);
        integracao.setTipo(CanalTipo.WHATSAPP);
        integracao.setNome("WhatsApp - " + firstNotBlank(phone.verifiedName(), phone.displayPhoneNumber(), request.phoneNumberId()));
        integracao.setStatus(IntegracaoStatus.RASCUNHO);
        integracao.setExternalAccountId(request.phoneNumberId());
        integracao.setDisplayAddress(phone.displayPhoneNumber());
        integracao.setApiVersion(normalizedGraphVersion());
        integracao.setProviderBusinessAccountId(request.wabaId());
        integracao.setProviderBusinessId(trimToNull(request.businessId()));
        integracao.setOnboardingMethod("META_EMBEDDED_SIGNUP");
        integracao.setAccessTokenEncrypted(secretService.encrypt(accessToken));
        integracao.setAppSecretEncrypted(secretService.encrypt(appSecret.trim()));
        integracao.setRegistrationPinEncrypted(secretService.encrypt(request.registrationPin()));
        integracao.setTokenExpiresAt(expiresIn > 0 ? LocalDateTime.now().plusSeconds(expiresIn) : null);
        integracao.setUltimoErro(null);
        integracao = integracaoRepository.saveAndFlush(integracao);

        try {
            registerPhone(request.phoneNumberId(), request.registrationPin(), accessToken);
            subscribeWaba(request.wabaId(), callbackUrl(integracao), integracao.getWebhookToken(), accessToken);
            integracao.setStatus(IntegracaoStatus.ATIVA);
            integracao.setLastSyncAt(LocalDateTime.now());
            integracao.setUltimoErro(null);
            integracao = integracaoRepository.save(integracao);
        } catch (RestClientException exception) {
            integracao.setStatus(IntegracaoStatus.ERRO);
            integracao.setUltimoErro(metaErrorMessage(exception));
            integracaoRepository.save(integracao);
            throw metaError("A Meta autorizou a conta, mas não concluiu o registro do número ou do webhook", exception);
        }

        IntegracaoResponse response = integrationService.toResponse(integracao);
        return new MetaEmbeddedSignupResult(
                response,
                request.wabaId(),
                request.phoneNumberId(),
                phone.displayPhoneNumber(),
                true
        );
    }

    private JsonNode exchangeCode(String code) {
        return graphClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/{version}/oauth/access_token")
                        .queryParam("client_id", appId.trim())
                        .queryParam("client_secret", appSecret.trim())
                        .queryParam("code", code)
                        .build(normalizedGraphVersion()))
                .retrieve()
                .body(JsonNode.class);
    }

    private PhoneNumberData fetchAndValidatePhone(String wabaId, String phoneNumberId, String accessToken) {
        JsonNode response = graphClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/{version}/{wabaId}/phone_numbers")
                        .queryParam("fields", "id,display_phone_number,verified_name")
                        .build(normalizedGraphVersion(), wabaId))
                .headers(headers -> headers.setBearerAuth(accessToken))
                .retrieve()
                .body(JsonNode.class);

        if (response != null) {
            for (JsonNode item : response.path("data")) {
                if (phoneNumberId.equals(item.path("id").asText())) {
                    return new PhoneNumberData(
                            item.path("display_phone_number").asText(""),
                            item.path("verified_name").asText("")
                    );
                }
            }
        }
        throw new IllegalArgumentException("O Phone Number ID informado não pertence ao WABA autorizado");
    }

    private void registerPhone(String phoneNumberId, String pin, String accessToken) {
        graphClient.post()
                .uri("/{version}/{phoneNumberId}/register", normalizedGraphVersion(), phoneNumberId)
                .headers(headers -> headers.setBearerAuth(accessToken))
                .body(Map.of("messaging_product", "whatsapp", "pin", pin))
                .retrieve()
                .toBodilessEntity();
    }

    private void subscribeWaba(String wabaId, String callbackUrl, String verifyToken, String accessToken) {
        graphClient.post()
                .uri("/{version}/{wabaId}/subscribed_apps", normalizedGraphVersion(), wabaId)
                .headers(headers -> headers.setBearerAuth(accessToken))
                .body(Map.of(
                        "override_callback_uri", callbackUrl,
                        "verify_token", verifyToken
                ))
                .retrieve()
                .toBodilessEntity();
    }

    private String callbackUrl(CanalIntegracao integracao) {
        return publicBaseUrl.replaceAll("/+$", "")
                + "/" + integracao.getEmpresa().getSlug()
                + "/api/omnichannel/webhooks/meta/" + integracao.getWebhookToken();
    }

    private void ensureConfigured() {
        if (!config().enabled()) {
            throw new IllegalStateException("Configure META_APP_ID, META_APP_SECRET e META_CONFIGURATION_ID no servidor");
        }
        if (!publicBaseUrl.toLowerCase().startsWith("https://")) {
            throw new IllegalStateException("OMNICHANNEL_PUBLIC_BASE_URL deve usar HTTPS para o Embedded Signup");
        }
    }

    private String normalizedGraphVersion() {
        String value = notBlank(graphVersion) ? graphVersion.trim().toLowerCase() : "v24.0";
        return value.startsWith("v") ? value : "v" + value;
    }

    private String normalizedSessionInfoVersion() {
        String value = notBlank(sessionInfoVersion) ? sessionInfoVersion.trim() : "3";
        return value.matches("[1-9][0-9]*") ? value : "3";
    }

    private String requiredText(JsonNode node, String field, String error) {
        String value = node == null ? "" : node.path(field).asText("");
        if (value.isBlank()) throw new IllegalStateException(error);
        return value;
    }

    private IllegalStateException metaError(String prefix, RestClientException exception) {
        return new IllegalStateException(prefix + ". " + metaErrorMessage(exception));
    }

    private String metaErrorMessage(RestClientException exception) {
        if (exception instanceof RestClientResponseException responseException) {
            return "A API da Meta respondeu HTTP " + responseException.getStatusCode().value()
                    + ". Verifique as permissões, o número e a configuração do aplicativo.";
        }
        return "Não foi possível conectar à API da Meta.";
    }

    private String firstNotBlank(String... values) {
        for (String value : values) if (notBlank(value)) return value.trim();
        return "Canal";
    }

    private String trimToNull(String value) {
        return notBlank(value) ? value.trim() : null;
    }

    private boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    private record PhoneNumberData(String displayPhoneNumber, String verifiedName) {}
}
