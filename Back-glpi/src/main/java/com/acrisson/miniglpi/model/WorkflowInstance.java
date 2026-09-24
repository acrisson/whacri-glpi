package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
@Table(name = "workflow_instance")
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class WorkflowInstance extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "definition_id", nullable = false)
    private WorkflowDefinition definition;

    @ManyToOne
    private WorkflowStep currentStep;

    @ManyToOne
    private Usuario solicitante;

    @Column(nullable = false, length = 200)
    private String titulo;

    @Column(length = 120)
    private String businessKey;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private WorkflowInstanceStatus status = WorkflowInstanceStatus.EM_ANDAMENTO;

    @Lob
    private String formDataJson;

    private LocalDateTime startedAt;

    private LocalDateTime finishedAt;
}
