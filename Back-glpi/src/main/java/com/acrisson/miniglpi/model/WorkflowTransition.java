package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
@Table(name = "workflow_transition")
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class WorkflowTransition extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "definition_id", nullable = false)
    private WorkflowDefinition definition;

    @ManyToOne
    @JoinColumn(name = "from_step_id", nullable = false)
    private WorkflowStep fromStep;

    @ManyToOne
    @JoinColumn(name = "to_step_id", nullable = false)
    private WorkflowStep toStep;

    @Column(nullable = false, length = 80)
    private String acao;

    @Column(length = 160)
    private String nome;

    @Column(length = 500)
    private String condicao;

    @Builder.Default
    @Column(nullable = false)
    private Integer ordem = 0;
}
