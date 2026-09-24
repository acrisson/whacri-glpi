package com.acrisson.miniglpi.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

@Entity
@JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
@Table(name = "workflow_history")
@Getter @Setter
@NoArgsConstructor @AllArgsConstructor @Builder
public class WorkflowHistory extends AuditableEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "instance_id", nullable = false)
    private WorkflowInstance instance;

    @ManyToOne
    private WorkflowTask task;

    @ManyToOne
    private Usuario actor;

    @Column(nullable = false, length = 80)
    private String acao;

    @Column(length = 80)
    private String fromStepKey;

    @Column(length = 80)
    private String toStepKey;

    @Column(length = 1000)
    private String comentario;

    @Column(length = 255)
    private String attachmentName;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String attachmentData;
}
