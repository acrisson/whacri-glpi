package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.WorkflowStep;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface WorkflowStepRepository extends JpaRepository<WorkflowStep, Long> {
    List<WorkflowStep> findByDefinitionIdOrderByOrdemAsc(Long definitionId);

    Optional<WorkflowStep> findByDefinitionIdAndChave(Long definitionId, String chave);
}
