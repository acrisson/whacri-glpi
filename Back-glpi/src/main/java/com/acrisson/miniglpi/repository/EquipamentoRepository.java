package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.Equipamento;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EquipamentoRepository extends TenantRepository<Equipamento> {
    long countByEmpresaId(Long empresaId);
}
