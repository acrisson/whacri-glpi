package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "omni_contatos", uniqueConstraints = @UniqueConstraint(
        name = "uk_omni_contato_empresa_canal_external",
        columnNames = {"empresa_id", "tipo", "external_id"}
))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class ContatoExterno extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(nullable = false)
    private EmpresaOmnichannel empresa;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private CanalTipo tipo;

    @Column(name = "external_id", nullable = false, length = 240)
    private String externalId;

    @Column(length = 200)
    private String nome;

    @Column(length = 240)
    private String endereco;
}
