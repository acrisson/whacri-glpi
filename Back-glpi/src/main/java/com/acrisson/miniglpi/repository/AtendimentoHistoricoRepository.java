package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.AtendimentoHistorico;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AtendimentoHistoricoRepository extends JpaRepository<AtendimentoHistorico,Long> {
    List<AtendimentoHistorico> findByEmpresaIdAndChamadoIdOrderByOcorridoEmDescIdDesc(Long empresaId, Long chamadoId, Pageable page);
    long countByEmpresaIdAndTipo(Long empresaId, com.acrisson.miniglpi.model.TipoEventoAtendimento tipo);
}
