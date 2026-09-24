package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.WorkflowDefinition;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface WorkflowDefinitionRepository extends TenantRepository<WorkflowDefinition> {
    Optional<WorkflowDefinition> findByChaveAndVersao(String chave, Integer versao);

    Optional<WorkflowDefinition> findFirstByChaveAndAtivoTrueOrderByVersaoDesc(String chave);
    Optional<WorkflowDefinition> findFirstByEmpresaIdAndChaveAndAtivoTrueOrderByVersaoDesc(Long empresaId, String chave);

    boolean existsByChaveAndVersao(String chave, Integer versao);
    boolean existsByEmpresaIdAndChaveAndVersao(Long empresaId, String chave, Integer versao);
}
