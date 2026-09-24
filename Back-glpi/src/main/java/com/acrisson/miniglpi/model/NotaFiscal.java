package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class NotaFiscal extends AuditableEntity implements TenantOwned {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String numero;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal valorAquisicao;

    private LocalDate dataCompra;
    private String fornecedor;

    @ManyToOne
    private CentroCusto centroCusto;

    @ManyToOne
    private Equipamento equipamento;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id", nullable = false)
    private EmpresaOmnichannel empresa;
}
