package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.Chamado;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChamadoRepository extends TenantRepository<Chamado> {
    long countByEmpresaId(Long empresaId);
    @org.springframework.data.jpa.repository.Query(value="SELECT id FROM chamado WHERE id=:id AND empresa_id=:empresa FOR UPDATE", nativeQuery=true)
    java.util.Optional<Long> lockTicket(@org.springframework.data.repository.query.Param("id") Long id, @org.springframework.data.repository.query.Param("empresa") Long empresa);
    java.util.Optional<Chamado> findByIdAndEmpresaId(Long id, Long empresaId);

    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths={"tecnicoResponsavel", "usuarioSolicitante", "empresa", "equipamento"})
    java.util.List<Chamado> findAllByEmpresaId(Long empresaId);
}
