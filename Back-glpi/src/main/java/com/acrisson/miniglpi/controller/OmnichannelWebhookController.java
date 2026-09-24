package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.OmnichannelDtos.EmailWebhookRequest;
import com.acrisson.miniglpi.model.CanalIntegracao;
import com.acrisson.miniglpi.model.CanalTipo;
import com.acrisson.miniglpi.service.OmnichannelIntegrationService;
import com.acrisson.miniglpi.service.OmnichannelService;
import com.acrisson.miniglpi.service.OmnichannelService.InboundEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Map;

@RestController
@RequestMapping("/public/omnichannel/webhooks")
@RequiredArgsConstructor
public class OmnichannelWebhookController {
    private final OmnichannelIntegrationService integrationService;
    private final OmnichannelService omnichannelService;
    private final ObjectMapper objectMapper;

    @GetMapping("/{empresaSlug}/meta/{webhookToken}")
    public ResponseEntity<String> verificarMeta(
            @PathVariable String empresaSlug,
            @PathVariable String webhookToken,
            @RequestParam(name = "hub.mode", required = false) String mode,
            @RequestParam(name = "hub.verify_token", required = false) String verifyToken,
            @RequestParam(name = "hub.challenge", required = false) String challenge
    ) {
        CanalIntegracao integracao = integrationService.buscarPorWebhookParaVerificacao(webhookToken);
        validarEmpresa(integracao, empresaSlug);
        if (!"subscribe".equals(mode) || !webhookToken.equals(verifyToken) || challenge == null) {
            return ResponseEntity.status(403).body("Webhook inválido");
        }
        return ResponseEntity.ok(challenge);
    }

    @PostMapping("/{empresaSlug}/meta/{webhookToken}")
    public ResponseEntity<Map<String, Object>> receberMeta(
            @PathVariable String empresaSlug,
            @PathVariable String webhookToken,
            @RequestHeader(name = "X-Hub-Signature-256", required = false) String signature,
            @RequestBody String body
    ) throws Exception {
        CanalIntegracao integracao = integrationService.buscarPorWebhook(webhookToken);
        validarEmpresa(integracao, empresaSlug);
        if (integracao.getTipo() != CanalTipo.WHATSAPP && integracao.getTipo() != CanalTipo.INSTAGRAM) {
            throw new IllegalArgumentException("Este webhook não pertence a um canal da Meta");
        }
        validarAssinatura(integracao, signature, body);
        JsonNode root = objectMapper.readTree(body);
        int processadas = integracao.getTipo().name().equals("WHATSAPP")
                ? processarWhatsApp(integracao, root)
                : processarInstagram(integracao, root);
        return ResponseEntity.ok(Map.of("received", true, "processed", processadas));
    }

    @PostMapping("/{empresaSlug}/email/{webhookToken}")
    public ResponseEntity<Map<String, Object>> receberEmail(
            @PathVariable String empresaSlug,
            @PathVariable String webhookToken,
            @Valid @RequestBody EmailWebhookRequest request
    ) {
        CanalIntegracao integracao = integrationService.buscarPorWebhook(webhookToken);
        validarEmpresa(integracao, empresaSlug);
        if (integracao.getTipo() != CanalTipo.GMAIL
                && integracao.getTipo() != CanalTipo.MICROSOFT
                && integracao.getTipo() != CanalTipo.IMAP) {
            throw new IllegalArgumentException("Este webhook não pertence a um canal de e-mail");
        }
        boolean received = omnichannelService.receber(integracao, new InboundEvent(
                request.providerMessageId(), request.externalThreadId(), request.from(), request.fromName(),
                request.from(), request.subject(), request.text(), request.timestamp()
        ));
        return ResponseEntity.ok(Map.of("received", true, "processed", received ? 1 : 0));
    }

    private int processarWhatsApp(CanalIntegracao integracao, JsonNode root) {
        int count = 0;
        for (JsonNode entry : root.path("entry")) {
            for (JsonNode change : entry.path("changes")) {
                JsonNode value = change.path("value");
                JsonNode contact = value.path("contacts").path(0);
                for (JsonNode message : value.path("messages")) {
                    String from = message.path("from").asText();
                    String name = contact.path("profile").path("name").asText(from);
                    String text = extractMetaText(message);
                    boolean received = omnichannelService.receber(integracao, new InboundEvent(
                            message.path("id").asText(), from, from, name, from, null, text,
                            OmnichannelService.fromEpoch(message.path("timestamp").asLong())
                    ));
                    if (received) count++;
                }
            }
        }
        return count;
    }

    private int processarInstagram(CanalIntegracao integracao, JsonNode root) {
        int count = 0;
        for (JsonNode entry : root.path("entry")) {
            for (JsonNode event : entry.path("messaging")) {
                JsonNode message = event.path("message");
                if (message.isMissingNode() || message.path("is_echo").asBoolean(false)) continue;
                String from = event.path("sender").path("id").asText();
                boolean received = omnichannelService.receber(integracao, new InboundEvent(
                        message.path("mid").asText(), from, from, from, from, null,
                        extractMetaText(message), OmnichannelService.fromEpoch(event.path("timestamp").asLong())
                ));
                if (received) count++;
            }
        }
        return count;
    }

    private String extractMetaText(JsonNode message) {
        String text = message.path("text").path("body").asText();
        if (text.isBlank()) text = message.path("text").asText();
        if (text.isBlank()) text = "[Mensagem " + message.path("type").asText("multimídia") + "]";
        return text;
    }

    private void validarAssinatura(CanalIntegracao integracao, String signature, String body) throws Exception {
        String secret = integrationService.appSecret(integracao);
        if (secret == null || secret.isBlank()) throw new IllegalStateException("App Secret da Meta não configurado");
        if (signature == null || !signature.startsWith("sha256=")) throw new IllegalArgumentException("Assinatura do webhook ausente");
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String expected = "sha256=" + HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), signature.getBytes(StandardCharsets.UTF_8))) {
            throw new IllegalArgumentException("Assinatura do webhook inválida");
        }
    }

    private void validarEmpresa(CanalIntegracao integracao, String empresaSlug) {
        if (!integracao.getEmpresa().getSlug().equalsIgnoreCase(empresaSlug)) {
            throw new IllegalArgumentException("O webhook não pertence à empresa informada na URL");
        }
        if (!integracao.getEmpresa().isAtiva()) throw new org.springframework.security.access.AccessDeniedException("Empresa indisponível");
        com.acrisson.miniglpi.tenant.TenantContext.set(integracao.getEmpresa());
    }
}
