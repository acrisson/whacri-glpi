package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class ChamadoComentario extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 2000)
    private String mensagem;

    private Long autorId;
    private String autorNome;
    private String autorRole;

    @ManyToOne(fetch = FetchType.LAZY)
    @JsonIgnore
    private Chamado chamado;
}
