package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.CanalTipo;
import com.acrisson.miniglpi.model.ContatoExterno;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ContatoExternoRepository extends JpaRepository<ContatoExterno, Long> {
    Optional<ContatoExterno> findByEmpresaIdAndTipoAndExternalId(Long empresaId, CanalTipo tipo, String externalId);
}
