package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "omni_empresas", uniqueConstraints = @UniqueConstraint(name = "uk_omni_empresa_slug", columnNames = "slug"))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class EmpresaOmnichannel extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 160)
    private String nome;

    @Column(nullable = false, length = 100)
    private String slug;

    @Builder.Default
    @Column(nullable = false)
    private boolean ativa = true;
}
