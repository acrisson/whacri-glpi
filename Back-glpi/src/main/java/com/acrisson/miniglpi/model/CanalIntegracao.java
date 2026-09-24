package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "omni_integracoes", uniqueConstraints = @UniqueConstraint(name = "uk_omni_webhook_token", columnNames = "webhook_token"))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class CanalIntegracao extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private EmpresaOmnichannel empresa;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private CanalTipo tipo;

    @Column(nullable = false, length = 160)
    private String nome;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private IntegracaoStatus status = IntegracaoStatus.RASCUNHO;

    @Column(length = 200)
    private String externalAccountId;

    @Column(length = 240)
    private String displayAddress;

    @Column(length = 30)
    private String apiVersion;

    @Column(length = 100)
    private String providerBusinessAccountId;

    @Column(length = 100)
    private String providerBusinessId;

    @Column(length = 50)
    private String onboardingMethod;

    @Column(name = "webhook_token", nullable = false, length = 80)
    private String webhookToken;

    @JsonIgnore
    @Column(length = 8000)
    private String accessTokenEncrypted;

    @JsonIgnore
    @Column(length = 8000)
    private String appSecretEncrypted;

    @JsonIgnore
    @Column(length = 8000)
    private String registrationPinEncrypted;

    @Column(length = 240)
    private String smtpHost;

    private Integer smtpPort;

    @Column(length = 240)
    private String smtpUsername;

    @JsonIgnore
    @Column(length = 8000)
    private String smtpPasswordEncrypted;

    private LocalDateTime tokenExpiresAt;
    private LocalDateTime lastSyncAt;

    @Column(length = 1000)
    private String ultimoErro;
}
