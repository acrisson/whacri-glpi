package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;
import lombok.*;

@Entity
@Table(name="chamado_atribuicao", indexes=@Index(name="idx_atribuicao_empresa_chamado", columnList="empresa_id,chamado_id,occurred_at"))
@Getter @Setter @NoArgsConstructor
public class ChamadoAtribuicao {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
  @ManyToOne(optional=false, fetch=FetchType.LAZY) @JsonIgnore
  @org.hibernate.annotations.OnDelete(action=org.hibernate.annotations.OnDeleteAction.CASCADE)
  private Chamado chamado;
  @Column(nullable=false) private Long empresaId;
  @Column(nullable=false) private Long autorId;
  @Column(nullable=false, length=160) private String autorNome;
  private Long anteriorId;
  private String anteriorNome;
  private Long novoId;
  private String novoNome;
  @Column(nullable=false) private Instant occurredAt = Instant.now();
  @Column(nullable=false, length=40) private String action;
}
