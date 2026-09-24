package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.NotaFiscal;
import com.acrisson.miniglpi.repository.NotaFiscalRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.List;
import com.acrisson.miniglpi.tenant.TenantContext;

@Service
@RequiredArgsConstructor
public class NotaFiscalService extends CrudService<NotaFiscal> {
    private final NotaFiscalRepository repository;
    protected com.acrisson.miniglpi.repository.TenantRepository<NotaFiscal> repository() { return repository; }
    public List<NotaFiscal> porCentroCusto(Long id) { return repository.findByEmpresaIdAndCentroCustoId(TenantContext.requireId(), id); }
    public BigDecimal totalGeral() { return repository.totalGeralPorEmpresa(TenantContext.requireId()); }

    @Override
    public NotaFiscal atualizar(Long id, NotaFiscal notaFiscal) {
        buscar(id); // Validate entity exists
        notaFiscal.setId(id);
        applyTenant(notaFiscal);
        return repository.save(notaFiscal);
    }
}
