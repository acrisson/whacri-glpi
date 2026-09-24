package com.acrisson.miniglpi.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(indexes={
    @Index(name="idx_chamado_empresa_responsavel_status_data", columnList="empresa_id,tecnico_responsavel_id,status,data_abertura"),
    @Index(name="idx_chamado_empresa_nivel_status", columnList="empresa_id,nivel_suporte,status")
})
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class Chamado extends AuditableEntity implements TenantOwned {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String titulo;

    @Column(length = 2000)
    private String descricao;

    @Enumerated(EnumType.STRING)
    private Prioridade prioridade;

    @Enumerated(EnumType.STRING)
    private StatusChamado status;

    private LocalDateTime dataAbertura;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name="nivel_suporte", nullable=false, length=2)
    private NivelSuporte nivelSuporte = NivelSuporte.N1;

    @Column(name="data_atribuicao")
    private LocalDateTime dataAtribuicao;

    @Column(name="data_ultimo_atendimento")
    private LocalDateTime dataUltimoAtendimento;

    @Column(name="data_escalonamento")
    private LocalDateTime dataEscalonamento;

    @Version
    private Long versao;

    @Column(length = 120)
    private String setorSolicitante;

    @Enumerated(EnumType.STRING)
    @Column(length = 30)
    private CanalTipo origemCanal;

    @Column(length = 240)
    private String contatoExterno;

    @Column(length = 300)
    private String conversaExternaId;

    @ManyToOne
    private Usuario usuarioSolicitante;

    @ManyToOne
    @com.fasterxml.jackson.databind.annotation.JsonSerialize(using=com.acrisson.miniglpi.dto.TechnicianSummarySerializer.class)
    private Usuario tecnicoResponsavel;

    @ManyToOne
    private Equipamento equipamento;

    @Builder.Default
    @OneToMany(mappedBy = "chamado", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ChamadoAnexo> anexos = new ArrayList<>();

    @Builder.Default
    @OrderBy("createdAt ASC")
    @OneToMany(mappedBy = "chamado", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ChamadoComentario> comentarios = new ArrayList<>();

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "empresa_id", nullable = false)
    private EmpresaOmnichannel empresa;
}
