package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

@Entity
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class ChamadoAnexo extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String nomeArquivo;
    private String tipoConteudo;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String dados;

    @ManyToOne(fetch = FetchType.LAZY)
    @JsonIgnore
    private Chamado chamado;
}
