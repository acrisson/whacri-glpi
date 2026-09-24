package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "omni_conversas", indexes = @Index(name = "idx_omni_conversa_ultima", columnList = "last_message_at"))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class ConversaOmnichannel extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private EmpresaOmnichannel empresa;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private CanalIntegracao integracao;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private ContatoExterno contato;

    @OneToOne(fetch = FetchType.LAZY)
    private Chamado chamado;

    @Column(length = 300)
    private String externalThreadId;

    @Builder.Default
    @Column(nullable = false)
    private boolean aberta = true;

    @Column(name = "last_message_at", nullable = false)
    private LocalDateTime lastMessageAt;
}
