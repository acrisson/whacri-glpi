package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
@Table(name = "workflow_task")
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class WorkflowTask extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "instance_id", nullable = false)
    private WorkflowInstance instance;

    @ManyToOne
    @JoinColumn(name = "step_id", nullable = false)
    private WorkflowStep step;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private WorkflowTaskStatus status = WorkflowTaskStatus.PENDENTE;

    @ManyToOne
    private Usuario assignedUser;

    @Column(length = 80)
    private String assignedRole;

    @Column(length = 160)
    private String assignedGroup;

    @ManyToOne
    private Usuario completedBy;

    @Column(length = 80)
    private String acaoExecutada;

    @Column(length = 1000)
    private String comentario;

    private LocalDateTime dueAt;

    private LocalDateTime completedAt;
}
