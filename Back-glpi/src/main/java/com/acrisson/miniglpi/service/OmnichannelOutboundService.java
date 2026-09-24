package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.CanalIntegracao;
import com.acrisson.miniglpi.model.CanalTipo;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OmnichannelOutboundService {
    private final OmnichannelIntegrationService integrationService;
    private final RestClient restClient = RestClient.create();

    public String enviar(CanalIntegracao integracao, String destinatario, String texto) {
        return switch (integracao.getTipo()) {
            case WHATSAPP -> enviarWhatsApp(integracao, destinatario, texto);
            case INSTAGRAM -> enviarInstagram(integracao, destinatario, texto);
            case GMAIL -> enviarGmail(integracao, destinatario, texto);
            case MICROSOFT -> enviarMicrosoft(integracao, destinatario, texto);
            case IMAP -> enviarSmtp(integracao, destinatario, texto);
        };
    }

    private String enviarWhatsApp(CanalIntegracao item, String to, String text) {
        JsonNode response = restClient.post()
                .uri("https://graph.facebook.com/{version}/{account}/messages", version(item), item.getExternalAccountId())
                .headers(headers -> headers.setBearerAuth(token(item)))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("messaging_product", "whatsapp", "to", to, "type", "text", "text", Map.of("body", text)))
                .retrieve().body(JsonNode.class);
        return response != null ? response.path("messages").path(0).path("id").asText(UUID.randomUUID().toString()) : UUID.randomUUID().toString();
    }

    private String enviarInstagram(CanalIntegracao item, String to, String text) {
        JsonNode response = restClient.post()
                .uri("https://graph.instagram.com/{version}/{account}/messages", version(item), item.getExternalAccountId())
                .headers(headers -> headers.setBearerAuth(token(item)))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("recipient", Map.of("id", to), "message", Map.of("text", text)))
                .retrieve().body(JsonNode.class);
        return response != null ? response.path("message_id").asText(UUID.randomUUID().toString()) : UUID.randomUUID().toString();
    }

    private String enviarGmail(CanalIntegracao item, String to, String text) {
        String from = item.getDisplayAddress() == null ? item.getSmtpUsername() : item.getDisplayAddress();
        String mime = "From: " + from + "\r\nTo: " + to + "\r\nSubject: Atendimento WHACRI\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + text;
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(mime.getBytes(StandardCharsets.UTF_8));
        JsonNode response = restClient.post()
                .uri("https://gmail.googleapis.com/gmail/v1/users/{user}/messages/send", item.getExternalAccountId())
                .headers(headers -> headers.setBearerAuth(token(item)))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("raw", raw))
                .retrieve().body(JsonNode.class);
        return response != null ? response.path("id").asText(UUID.randomUUID().toString()) : UUID.randomUUID().toString();
    }

    private String enviarMicrosoft(CanalIntegracao item, String to, String text) {
        String account = "me".equalsIgnoreCase(item.getExternalAccountId()) ? "me" : "users/" + item.getExternalAccountId();
        restClient.post()
                .uri("https://graph.microsoft.com/v1.0/" + account + "/sendMail")
                .headers(headers -> headers.setBearerAuth(token(item)))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("message", Map.of(
                        "subject", "Atendimento WHACRI",
                        "body", Map.of("contentType", "Text", "content", text),
                        "toRecipients", new Object[]{Map.of("emailAddress", Map.of("address", to))}
                )))
                .retrieve().toBodilessEntity();
        return "ms-" + UUID.randomUUID();
    }

    private String enviarSmtp(CanalIntegracao item, String to, String text) {
        try {
            JavaMailSenderImpl sender = new JavaMailSenderImpl();
            sender.setHost(item.getSmtpHost());
            sender.setPort(item.getSmtpPort() == null ? 587 : item.getSmtpPort());
            sender.setUsername(item.getSmtpUsername());
            sender.setPassword(integrationService.smtpPassword(item));
            Properties properties = sender.getJavaMailProperties();
            properties.put("mail.smtp.auth", "true");
            properties.put("mail.smtp.starttls.enable", "true");
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, "UTF-8");
            helper.setFrom(item.getDisplayAddress() == null ? item.getSmtpUsername() : item.getDisplayAddress());
            helper.setTo(to);
            helper.setSubject("Atendimento WHACRI");
            helper.setText(text, false);
            sender.send(message);
            return "smtp-" + UUID.randomUUID();
        } catch (Exception exception) {
            throw new IllegalStateException("Falha ao enviar a resposta por SMTP: " + exception.getMessage(), exception);
        }
    }

    private String token(CanalIntegracao item) {
        String token = integrationService.accessToken(item);
        if (token == null || token.isBlank()) throw new IllegalStateException("Credencial do canal não configurada");
        return token;
    }

    private String version(CanalIntegracao item) {
        return item.getApiVersion() == null || item.getApiVersion().isBlank() ? "v24.0" : item.getApiVersion();
    }
}
