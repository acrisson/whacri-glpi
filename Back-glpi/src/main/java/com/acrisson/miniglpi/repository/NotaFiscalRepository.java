package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.NotaFiscal;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.util.List;

public interface NotaFiscalRepository extends TenantRepository<NotaFiscal> {
    List<NotaFiscal> findByEmpresaIdAndCentroCustoId(Long empresaId, Long centroCustoId);

    long countByEmpresaId(Long empresaId);

    @Query("select coalesce(sum(n.valorAquisicao), 0) from NotaFiscal n where n.empresa.id = :empresaId")
    BigDecimal totalGeralPorEmpresa(Long empresaId);
}
