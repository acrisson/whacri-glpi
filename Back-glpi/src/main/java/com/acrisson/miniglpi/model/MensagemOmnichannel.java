package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "omni_mensagens", uniqueConstraints = @UniqueConstraint(
        name = "uk_omni_integracao_provider_message",
        columnNames = {"integracao_id", "provider_message_id"}
), indexes = @Index(name = "idx_omni_mensagem_conversa_data", columnList = "conversa_id,provider_timestamp"))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class MensagemOmnichannel extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private ConversaOmnichannel conversa;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private CanalIntegracao integracao;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private DirecaoMensagem direcao;

    @Column(name = "provider_message_id", nullable = false, length = 300)
    private String providerMessageId;

    @Column(nullable = false, length = 8000)
    private String texto;

    @Column(name = "provider_timestamp", nullable = false)
    private LocalDateTime providerTimestamp;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private StatusMensagemCanal status;

    @Column(length = 1000)
    private String erro;
}
