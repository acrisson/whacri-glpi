package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;
import lombok.*;

@Entity
@Table(name="atendimento_historico", indexes={
    @Index(name="idx_atendimento_historico_empresa_chamado", columnList="empresa_id,chamado_id,ocorrido_em")
})
@Getter @Setter @NoArgsConstructor @Builder @AllArgsConstructor
public class AtendimentoHistorico {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ManyToOne(optional=false, fetch=FetchType.LAZY) @JsonIgnore
    @JoinColumn(name="chamado_id", nullable=false) private Chamado chamado;
    @Column(name="empresa_id", nullable=false) private Long empresaId;
    @Enumerated(EnumType.STRING) @Column(nullable=false, length=30) private TipoEventoAtendimento tipo;
    @Column(name="ocorrido_em", nullable=false, updatable=false) @Builder.Default private Instant ocorridoEm=Instant.now();
    @Column(name="autor_id", nullable=false) private Long autorId;
    @Column(name="autor_nome", nullable=false, length=160) private String autorNome;
    @Enumerated(EnumType.STRING) @Column(name="nivel_anterior", length=2) private NivelSuporte nivelAnterior;
    @Enumerated(EnumType.STRING) @Column(name="nivel_novo", length=2) private NivelSuporte nivelNovo;
    @Column(name="tecnico_anterior_id") private Long tecnicoAnteriorId;
    @Column(name="tecnico_anterior_nome", length=160) private String tecnicoAnteriorNome;
    @Column(name="tecnico_novo_id") private Long tecnicoNovoId;
    @Column(name="tecnico_novo_nome", length=160) private String tecnicoNovoNome;
    @Column(nullable=false, length=500) private String motivo;
    @Column(length=2000) private String observacao;
}
