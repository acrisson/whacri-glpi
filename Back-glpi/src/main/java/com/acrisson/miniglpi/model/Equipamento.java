package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(uniqueConstraints = @UniqueConstraint(name = "uk_equipamento_empresa_patrimonio", columnNames = {"empresa_id", "patrimonio"}))
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class Equipamento extends AuditableEntity implements TenantOwned {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String patrimonio;
    
    private String nome;
    private String tipo; // Notebook / Desktop / Impressora / etc.
    private String marca;
    private String modelo;
    private String serial;
    @Column(columnDefinition = "TEXT")
    private String monitor;
    @Column(columnDefinition = "TEXT")
    private String equipamentosVinculados;
    private String processador;
    private String memoria;
    @Column(columnDefinition = "TEXT")
    private String armazenamento;
    @Column(columnDefinition = "TEXT")
    private String placaDeVideo;

    @Enumerated(EnumType.STRING)
    private StatusEquipamento status;

    private String localizacao; // setor ou sala onde o equipamento está localizado
    private String usuarioResponsavel;

    @Column(precision = 12, scale = 2)
    private BigDecimal valor;

    @ManyToOne
    private CentroCusto centroCusto;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id", nullable = false)
    private EmpresaOmnichannel empresa;
}
