package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class Relatorio implements TenantOwned {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String nome;

    @Column(length = 500)
    private String descricao;

    @Column(nullable = false)
    private String tipo; // equipamentos, chamados, notas-fiscais, geral, etc.

    @Column(length = 1000)
    private String filtros; // JSON string with filters

    private String criadoEm;
    private String atualizadoEm;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id", nullable = false)
    private EmpresaOmnichannel empresa;
}
