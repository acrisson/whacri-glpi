package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.model.NotaFiscal;
import com.acrisson.miniglpi.service.NotaFiscalService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/notas-fiscais")
@RequiredArgsConstructor
public class NotaFiscalController {
    private final NotaFiscalService service;
    @PostMapping public NotaFiscal criar(@RequestBody NotaFiscal item) {
        NotaFiscal salva = service.criar(item);
        RealtimeWebSocket.publish("notas-fiscais", "created");
        return salva;
    }
    @GetMapping public List<NotaFiscal> listar() { return service.listar(); }
    @GetMapping("/{id}") public NotaFiscal buscar(@PathVariable Long id) { return service.buscar(id); }
    @GetMapping("/centro-custo/{id}") public List<NotaFiscal> porCentroCusto(@PathVariable Long id) { return service.porCentroCusto(id); }
    @PutMapping("/{id}") public NotaFiscal atualizar(@PathVariable Long id, @RequestBody NotaFiscal notaFiscal) {
        NotaFiscal atualizada = service.atualizar(id, notaFiscal);
        RealtimeWebSocket.publish("notas-fiscais", "updated");
        return atualizada;
    }
    @DeleteMapping("/{id}") public void deletar(@PathVariable Long id) {
        service.deletar(id);
        RealtimeWebSocket.publish("notas-fiscais", "deleted");
    }
}
