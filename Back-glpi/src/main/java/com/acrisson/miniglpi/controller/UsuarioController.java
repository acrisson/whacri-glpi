package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.dto.WorkflowUsuarioResponse;
import com.acrisson.miniglpi.service.UsuarioService;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.Authentication;

import java.util.List;

@RestController
@RequestMapping("/usuarios")
@RequiredArgsConstructor
public class UsuarioController {
    private final UsuarioService service;

    @PostMapping
    public Usuario criar(@RequestBody Usuario usuario) {
        Usuario salvo = service.criar(usuario);
        RealtimeWebSocket.publish("usuarios", "created");
        return salvo;
    }

    @GetMapping
    public List<Usuario> listar() { return service.listar(); }

    @GetMapping("/workflow-directory")
    public List<WorkflowUsuarioResponse> listarDiretorioWorkflow() {
        return service.listar().stream()
                .filter(usuario -> usuario.getAtivo() == null || usuario.getAtivo())
                .map(WorkflowUsuarioResponse::from)
                .toList();
    }

    @GetMapping("/{id}")
    public Usuario buscar(@PathVariable("id") Long id) { return service.buscar(id); }

    @PutMapping("/{id}")
    public Usuario atualizar(@PathVariable("id") Long id, @RequestBody Usuario usuario) {
        Usuario atualizado = service.atualizar(id, usuario);
        RealtimeWebSocket.publish("usuarios", "updated");
        return atualizado;
    }

    @PatchMapping("/{id}")
    public Usuario atualizarParcial(@PathVariable("id") Long id, @RequestBody Usuario usuario) {
        Usuario atualizado = service.atualizar(id, usuario);
        RealtimeWebSocket.publish("usuarios", "updated");
        return atualizado;
    }

    @PatchMapping("/{id}/senha")
    public Usuario atualizarSenha(@PathVariable("id") Long id, @RequestBody Usuario usuario) {
        Usuario atualizado = service.atualizarSenha(id, usuario.getSenha());
        RealtimeWebSocket.publish("usuarios", "updated");
        return atualizado;
    }

    @PatchMapping("/{id}/password")
    public Usuario atualizarPassword(@PathVariable("id") Long id, @RequestBody Usuario usuario) {
        return atualizarSenha(id, usuario);
    }

    @DeleteMapping("/{id}")
    public void deletar(@PathVariable("id") Long id, Authentication authentication) {
        Usuario alvo = service.buscar(id);
        if (authentication != null && alvo.getEmail().equalsIgnoreCase(authentication.getName())) {
            throw new IllegalArgumentException("Você não pode excluir o próprio usuário administrador");
        }
        service.deletar(id);
        RealtimeWebSocket.publish("usuarios", "deleted");
    }
}
