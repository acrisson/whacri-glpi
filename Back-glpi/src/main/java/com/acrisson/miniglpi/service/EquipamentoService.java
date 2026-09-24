package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Equipamento;
import com.acrisson.miniglpi.repository.EquipamentoRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class EquipamentoService extends CrudService<Equipamento> {
    private final EquipamentoRepository repository;
    
    protected com.acrisson.miniglpi.repository.TenantRepository<Equipamento> repository() { return repository; }

    @Override
    public Equipamento atualizar(Long id, Equipamento equipamento) {
        buscar(id); // Validate entity exists
        equipamento.setId(id);
        applyTenant(equipamento);
        return repository.save(equipamento);
    }
}
