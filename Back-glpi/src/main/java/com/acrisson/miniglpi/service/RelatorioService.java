package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Relatorio;
import com.acrisson.miniglpi.repository.RelatorioRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

@Service
@RequiredArgsConstructor
public class RelatorioService extends CrudService<Relatorio> {
    private final RelatorioRepository repository;
    protected com.acrisson.miniglpi.repository.TenantRepository<Relatorio> repository() { return repository; }

    @Override
    public Relatorio criar(Relatorio relatorio) {
        applyTenant(relatorio);
        relatorio.setCriadoEm(LocalDateTime.now().format(DateTimeFormatter.ISO_DATE_TIME));
        relatorio.setAtualizadoEm(LocalDateTime.now().format(DateTimeFormatter.ISO_DATE_TIME));
        return repository.save(relatorio);
    }

    @Override
    public Relatorio atualizar(Long id, Relatorio relatorio) {
        Relatorio existente = buscar(id);
        relatorio.setId(id);
        applyTenant(relatorio);
        relatorio.setCriadoEm(existente.getCriadoEm()); // Preserve creation timestamp
        relatorio.setAtualizadoEm(LocalDateTime.now().format(DateTimeFormatter.ISO_DATE_TIME));
        return repository.save(relatorio);
    }
}
