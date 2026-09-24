package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
@Table(
        name = "workflow_step",
        uniqueConstraints = @UniqueConstraint(columnNames = {"definition_id", "chave"})
)
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class WorkflowStep extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "definition_id", nullable = false)
    private WorkflowDefinition definition;

    @Column(nullable = false, length = 80)
    private String chave;

    @Column(nullable = false, length = 160)
    private String nome;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private WorkflowStepType tipo = WorkflowStepType.TAREFA;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private WorkflowAssigneeType responsavelTipo = WorkflowAssigneeType.SEM_RESPONSAVEL;

    @Column(length = 160)
    private String responsavelValor;

    private Integer prazoHoras;

    @Builder.Default
    @Column(nullable = false)
    private Integer ordem = 0;
}
