package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.WorkflowInstance;
import com.acrisson.miniglpi.model.WorkflowInstanceStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface WorkflowInstanceRepository extends JpaRepository<WorkflowInstance, Long> {
    List<WorkflowInstance> findByStatus(WorkflowInstanceStatus status);

    List<WorkflowInstance> findBySolicitanteId(Long solicitanteId);
}
