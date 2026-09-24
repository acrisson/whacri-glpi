package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.WorkflowStore;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkflowStoreRepository extends JpaRepository<WorkflowStore, Long> {
}
