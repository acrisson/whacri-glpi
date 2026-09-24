package com.acrisson.miniglpi.repository;
import com.acrisson.miniglpi.model.ChamadoAtribuicao;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
public interface ChamadoAtribuicaoRepository extends JpaRepository<ChamadoAtribuicao,Long> {
  List<ChamadoAtribuicao> findByEmpresaIdAndChamadoIdOrderByOccurredAtDescIdDesc(Long empresaId, Long chamadoId, Pageable page);
}
