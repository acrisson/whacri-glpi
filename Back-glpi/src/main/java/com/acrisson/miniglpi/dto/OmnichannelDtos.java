package com.acrisson.miniglpi.dto;

import com.acrisson.miniglpi.model.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.time.LocalDateTime;
import java.util.List;

public final class OmnichannelDtos {
    private OmnichannelDtos() {}

    public record EmpresaRequest(@NotBlank String nome, @NotBlank String slug) {}
    public record EmpresaResponse(Long id, String nome, String slug, boolean ativa) {}

    public record IntegracaoRequest(
            @NotNull Long empresaId,
            @NotNull CanalTipo tipo,
            @NotBlank String nome,
            String externalAccountId,
            String displayAddress,
            String apiVersion,
            String accessToken,
            String appSecret,
            String smtpHost,
            Integer smtpPort,
            String smtpUsername,
            String smtpPassword
    ) {}

    public record IntegracaoResponse(
            Long id,
            EmpresaResponse empresa,
            CanalTipo tipo,
            String nome,
            IntegracaoStatus status,
            String externalAccountId,
            String displayAddress,
            String apiVersion,
            String providerBusinessAccountId,
            String onboardingMethod,
            String webhookUrl,
            boolean credencialConfigurada,
            String ultimoErro,
            LocalDateTime lastSyncAt
    ) {}

    public record MetaEmbeddedSignupConfigResponse(
            boolean enabled,
            String appId,
            String configurationId,
            String graphVersion,
            String sessionInfoVersion,
            String solutionId
    ) {}

    public record MetaEmbeddedSignupCompleteRequest(
            @NotBlank String code,
            @NotBlank @Pattern(regexp = "[0-9]+", message = "WABA ID inválido") String wabaId,
            @NotBlank @Pattern(regexp = "[0-9]+", message = "Phone Number ID inválido") String phoneNumberId,
            String businessId,
            @NotBlank @Pattern(regexp = "[0-9]{6}", message = "Informe um PIN de 6 números") String registrationPin
    ) {}

    public record MetaEmbeddedSignupResult(
            IntegracaoResponse integracao,
            String wabaId,
            String phoneNumberId,
            String displayPhoneNumber,
            boolean webhookSubscribed
    ) {}

    public record MensagemResponse(
            Long id,
            DirecaoMensagem direcao,
            String providerMessageId,
            String texto,
            LocalDateTime data,
            StatusMensagemCanal status,
            String erro
    ) {}

    public record ConversaResumo(
            Long id,
            Long chamadoId,
            CanalTipo canal,
            String integracaoNome,
            String contatoNome,
            String contatoEndereco,
            String ultimaMensagem,
            LocalDateTime lastMessageAt,
            boolean aberta
    ) {}

    public record ConversaDetalhe(ConversaResumo conversa, List<MensagemResponse> mensagens) {}
    public record RespostaRequest(@NotBlank String texto) {}

    public record EmailWebhookRequest(
            @NotBlank String providerMessageId,
            String externalThreadId,
            @NotBlank String from,
            String fromName,
            String subject,
            @NotBlank String text,
            LocalDateTime timestamp
    ) {}
}
