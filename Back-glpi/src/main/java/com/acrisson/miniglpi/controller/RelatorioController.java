package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.model.Relatorio;
import com.acrisson.miniglpi.repository.ChamadoRepository;
import com.acrisson.miniglpi.repository.EquipamentoRepository;
import com.acrisson.miniglpi.repository.NotaFiscalRepository;
import com.acrisson.miniglpi.service.RelatorioService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import com.acrisson.miniglpi.tenant.TenantContext;

@RestController
@RequestMapping("/relatorios")
@RequiredArgsConstructor
public class RelatorioController {
    private final NotaFiscalRepository notaFiscalRepository;
    private final EquipamentoRepository equipamentoRepository;
    private final ChamadoRepository chamadoRepository;
    private final RelatorioService relatorioService;

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard() {
        Long empresaId = TenantContext.requireId();
        BigDecimal total = notaFiscalRepository.totalGeralPorEmpresa(empresaId);
        return Map.of(
                "totalInvestido", total,
                "totalEquipamentos", equipamentoRepository.countByEmpresaId(empresaId),
                "totalNotasFiscais", notaFiscalRepository.countByEmpresaId(empresaId),
                "totalChamados", chamadoRepository.countByEmpresaId(empresaId)
        );
    }

    // CRUD for custom report configurations
    @PostMapping
    public Relatorio criar(@RequestBody Relatorio relatorio) { return relatorioService.criar(relatorio); }

    @GetMapping
    public List<Relatorio> listar() { return relatorioService.listar(); }

    @GetMapping("/{id}")
    public Relatorio buscar(@PathVariable Long id) { return relatorioService.buscar(id); }

    @PutMapping("/{id}")
    public Relatorio atualizar(@PathVariable Long id, @RequestBody Relatorio relatorio) { return relatorioService.atualizar(id, relatorio); }

    @DeleteMapping("/{id}")
    public void deletar(@PathVariable Long id) { relatorioService.deletar(id); }
}

