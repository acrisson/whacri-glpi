package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(uniqueConstraints = @UniqueConstraint(name = "uk_centro_empresa_codigo", columnNames = {"empresa_id", "codigo"}))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class CentroCusto extends AuditableEntity implements TenantOwned {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String nome;

    @Column(nullable = false)
    private String codigo;

    private String departamento;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id", nullable = false)
    private EmpresaOmnichannel empresa;
}
