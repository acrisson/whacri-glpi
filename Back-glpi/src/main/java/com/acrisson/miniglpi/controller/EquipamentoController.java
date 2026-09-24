package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.model.Equipamento;
import com.acrisson.miniglpi.service.EquipamentoService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/equipamentos")
@RequiredArgsConstructor
public class EquipamentoController {
    private final EquipamentoService service;
    @PostMapping public Equipamento criar(@RequestBody Equipamento item) {
        Equipamento salvo = service.criar(item);
        RealtimeWebSocket.publish("equipamentos", "created");
        return salvo;
    }
    @GetMapping public List<Equipamento> listar() { return service.listar(); }
    @GetMapping("/{id}") public Equipamento buscar(@PathVariable Long id) { return service.buscar(id); }
    @PutMapping("/{id}") public Equipamento atualizar(@PathVariable Long id, @RequestBody Equipamento equipamento) {
        Equipamento atualizado = service.atualizar(id, equipamento);
        RealtimeWebSocket.publish("equipamentos", "updated");
        return atualizado;
    }
    @DeleteMapping("/{id}") public void deletar(@PathVariable Long id) {
        service.deletar(id);
        RealtimeWebSocket.publish("equipamentos", "deleted");
    }
}
