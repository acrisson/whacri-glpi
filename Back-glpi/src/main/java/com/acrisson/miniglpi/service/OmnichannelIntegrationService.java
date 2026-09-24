package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.OmnichannelDtos.*;
import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.CanalIntegracaoRepository;
import com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import com.acrisson.miniglpi.tenant.TenantContext;

@Service
@RequiredArgsConstructor
public class OmnichannelIntegrationService {
    private final EmpresaOmnichannelRepository empresaRepository;
    private final CanalIntegracaoRepository integracaoRepository;
    private final OmnichannelSecretService secretService;

    @Value("${app.omnichannel.public-base-url:https://whacri.com}")
    private String publicBaseUrl;

    @Transactional
    public EmpresaResponse criarEmpresa(EmpresaRequest request) {
        String slug = normalizeSlug(request.slug());
        empresaRepository.findBySlugIgnoreCase(slug).ifPresent(ignored -> {
            throw new com.acrisson.miniglpi.exception.BusinessException("Já existe uma empresa com este identificador");
        });
        EmpresaOmnichannel empresa = EmpresaOmnichannel.builder()
                .nome(request.nome().trim())
                .slug(slug)
                .ativa(true)
                .build();
        return toResponse(empresaRepository.save(empresa));
    }

    @Transactional(readOnly = true)
    public List<EmpresaResponse> listarEmpresas() {
        return List.of(toResponse(TenantContext.require()));
    }

    @Transactional
    public IntegracaoResponse salvarIntegracao(Long id, IntegracaoRequest request) {
        EmpresaOmnichannel empresa = empresaRepository.findById(request.empresaId())
                .orElseThrow(() -> new ResourceNotFoundException("Empresa não encontrada"));
        if (!TenantContext.requireId().equals(empresa.getId())) throw new ResourceNotFoundException("Empresa não encontrada");
        CanalIntegracao integracao = id == null
                ? CanalIntegracao.builder().webhookToken(UUID.randomUUID().toString()).status(IntegracaoStatus.RASCUNHO).build()
                : buscar(id);

        integracao.setEmpresa(empresa);
        integracao.setTipo(request.tipo());
        integracao.setNome(request.nome().trim());
        integracao.setExternalAccountId(trimToNull(request.externalAccountId()));
        integracao.setDisplayAddress(trimToNull(request.displayAddress()));
        integracao.setApiVersion(trimToNull(request.apiVersion()));
        integracao.setSmtpHost(trimToNull(request.smtpHost()));
        integracao.setSmtpPort(request.smtpPort());
        integracao.setSmtpUsername(trimToNull(request.smtpUsername()));
        if (notBlank(request.accessToken())) integracao.setAccessTokenEncrypted(secretService.encrypt(request.accessToken().trim()));
        if (notBlank(request.appSecret())) integracao.setAppSecretEncrypted(secretService.encrypt(request.appSecret().trim()));
        if (notBlank(request.smtpPassword())) integracao.setSmtpPasswordEncrypted(secretService.encrypt(request.smtpPassword()));
        if (integracao.getStatus() == IntegracaoStatus.ERRO) integracao.setStatus(IntegracaoStatus.RASCUNHO);
        integracao.setUltimoErro(null);
        return toResponse(integracaoRepository.save(integracao));
    }

    @Transactional(readOnly = true)
    public List<IntegracaoResponse> listarIntegracoes() {
        return integracaoRepository.findAllByEmpresaIdOrderByNomeAsc(TenantContext.requireId()).stream().map(this::toResponse).toList();
    }

    @Transactional
    public IntegracaoResponse ativar(Long id) {
        CanalIntegracao integracao = buscar(id);
        validarConfiguracao(integracao);
        integracao.setStatus(IntegracaoStatus.ATIVA);
        integracao.setUltimoErro(null);
        return toResponse(integracaoRepository.save(integracao));
    }

    @Transactional
    public IntegracaoResponse pausar(Long id) {
        CanalIntegracao integracao = buscar(id);
        integracao.setStatus(IntegracaoStatus.PAUSADA);
        return toResponse(integracaoRepository.save(integracao));
    }

    @Transactional
    public void excluir(Long id) {
        integracaoRepository.delete(buscar(id));
    }

    @Transactional(readOnly = true)
    public CanalIntegracao buscar(Long id) {
        CanalIntegracao item = integracaoRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Integração não encontrada"));
        if (!TenantContext.requireId().equals(item.getEmpresa().getId())) throw new ResourceNotFoundException("Integração não encontrada");
        return item;
    }

    @Transactional(readOnly = true)
    public CanalIntegracao buscarPorWebhook(String webhookToken) {
        CanalIntegracao integracao = integracaoRepository.findByWebhookToken(webhookToken)
                .orElseThrow(() -> new ResourceNotFoundException("Webhook não encontrado"));
        if (!integracao.getEmpresa().isAtiva()) {
            throw new com.acrisson.miniglpi.exception.BusinessException("A empresa desta integração está desativada");
        }
        if (integracao.getStatus() != IntegracaoStatus.ATIVA) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Esta integração não está ativa");
        }
        return integracao;
    }

    @Transactional(readOnly = true)
    public CanalIntegracao buscarPorWebhookParaVerificacao(String webhookToken) {
        CanalIntegracao integracao = integracaoRepository.findByWebhookToken(webhookToken)
                .orElseThrow(() -> new ResourceNotFoundException("Webhook não encontrado"));
        if (!integracao.getEmpresa().isAtiva() || integracao.getStatus() == IntegracaoStatus.PAUSADA) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Esta integração não pode ser verificada");
        }
        return integracao;
    }

    public String accessToken(CanalIntegracao integracao) {
        return secretService.decrypt(integracao.getAccessTokenEncrypted());
    }

    public String appSecret(CanalIntegracao integracao) {
        return secretService.decrypt(integracao.getAppSecretEncrypted());
    }

    public String smtpPassword(CanalIntegracao integracao) {
        return secretService.decrypt(integracao.getSmtpPasswordEncrypted());
    }

    private void validarConfiguracao(CanalIntegracao integracao) {
        if (!integracao.getEmpresa().isAtiva()) throw new com.acrisson.miniglpi.exception.BusinessException("A empresa está desativada");
        if (integracao.getTipo() == CanalTipo.IMAP) {
            if (!notBlank(integracao.getSmtpHost()) || !notBlank(integracao.getSmtpUsername()) || !notBlank(integracao.getSmtpPasswordEncrypted())) {
                throw new com.acrisson.miniglpi.exception.BusinessException("Complete as configurações de envio de e-mail deste canal antes de responder.");
            }
            return;
        }
        if (!notBlank(integracao.getExternalAccountId()) || !notBlank(integracao.getAccessTokenEncrypted())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Complete os dados de acesso deste canal e tente novamente.");
        }
        if ((integracao.getTipo() == CanalTipo.WHATSAPP || integracao.getTipo() == CanalTipo.INSTAGRAM)
                && !notBlank(integracao.getAppSecretEncrypted())) {
            throw new com.acrisson.miniglpi.exception.BusinessException("Complete a configuração de segurança da integração com a Meta e tente novamente.");
        }
    }

    public IntegracaoResponse toResponse(CanalIntegracao item) {
        String base = publicBaseUrl.replaceAll("/+$", "");
        String webhookPath = item.getTipo() == CanalTipo.GMAIL || item.getTipo() == CanalTipo.MICROSOFT || item.getTipo() == CanalTipo.IMAP
                ? "/api/omnichannel/webhooks/email/"
                : "/api/omnichannel/webhooks/meta/";
        return new IntegracaoResponse(
                item.getId(), toResponse(item.getEmpresa()), item.getTipo(), item.getNome(), item.getStatus(),
                item.getExternalAccountId(), item.getDisplayAddress(), item.getApiVersion(),
                item.getProviderBusinessAccountId(), item.getOnboardingMethod(),
                base + "/" + item.getEmpresa().getSlug() + webhookPath + item.getWebhookToken(),
                notBlank(item.getAccessTokenEncrypted()) || notBlank(item.getSmtpPasswordEncrypted()),
                item.getUltimoErro(), item.getLastSyncAt()
        );
    }

    private EmpresaResponse toResponse(EmpresaOmnichannel item) {
        return new EmpresaResponse(item.getId(), item.getNome(), item.getSlug(), item.isAtiva());
    }

    private String normalizeSlug(String value) {
        String normalized = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("(^-|-$)", "");
        if (normalized.isBlank()) throw new com.acrisson.miniglpi.exception.BusinessException("Identificador da empresa inválido");
        return normalized;
    }

    private boolean notBlank(String value) { return value != null && !value.isBlank(); }
    private String trimToNull(String value) { return notBlank(value) ? value.trim() : null; }
}
