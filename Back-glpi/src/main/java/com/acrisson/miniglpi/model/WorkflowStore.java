package com.acrisson.miniglpi.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "workflow_store")
@Getter
@Setter
@NoArgsConstructor
public class WorkflowStore extends AuditableEntity {
    @Id
    private Long id;

    @Column(name = "state_json", nullable = false, columnDefinition = "TEXT")
    private String stateJson;
}
