package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.WorkflowTask;
import com.acrisson.miniglpi.model.WorkflowTaskStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface WorkflowTaskRepository extends JpaRepository<WorkflowTask, Long> {
    List<WorkflowTask> findByStatus(WorkflowTaskStatus status);

    List<WorkflowTask> findByInstanceIdOrderByCreatedAtDesc(Long instanceId);

    List<WorkflowTask> findByAssignedUserIdAndStatus(Long assignedUserId, WorkflowTaskStatus status);

    List<WorkflowTask> findByAssignedRoleAndStatus(String assignedRole, WorkflowTaskStatus status);
}
