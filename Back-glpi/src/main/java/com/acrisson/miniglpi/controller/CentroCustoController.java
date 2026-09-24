package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.model.CentroCusto;
import com.acrisson.miniglpi.service.CentroCustoService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/centros-custo")
@RequiredArgsConstructor
public class CentroCustoController {
    private final CentroCustoService service;
    @PostMapping public CentroCusto criar(@RequestBody CentroCusto item) {
        CentroCusto salvo = service.criar(item);
        RealtimeWebSocket.publish("centros-custo", "created");
        return salvo;
    }
    @GetMapping public List<CentroCusto> listar() { return service.listar(); }
    @GetMapping("/{id}") public CentroCusto buscar(@PathVariable Long id) { return service.buscar(id); }
    @PutMapping("/{id}") public CentroCusto atualizar(@PathVariable Long id, @RequestBody CentroCusto centroCusto) {
        CentroCusto atualizado = service.atualizar(id, centroCusto);
        RealtimeWebSocket.publish("centros-custo", "updated");
        return atualizado;
    }
    @DeleteMapping("/{id}") public void deletar(@PathVariable Long id) {
        service.deletar(id);
        RealtimeWebSocket.publish("centros-custo", "deleted");
    }
}
