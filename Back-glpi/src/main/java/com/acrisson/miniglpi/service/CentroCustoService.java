package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.CentroCusto;
import com.acrisson.miniglpi.repository.CentroCustoRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class CentroCustoService extends CrudService<CentroCusto> {
    private final CentroCustoRepository repository;
    protected com.acrisson.miniglpi.repository.TenantRepository<CentroCusto> repository() { return repository; }

    @Override
    public CentroCusto atualizar(Long id, CentroCusto centroCusto) {
        buscar(id); // Validate entity exists
        centroCusto.setId(id);
        applyTenant(centroCusto);
        return repository.save(centroCusto);
    }
}
