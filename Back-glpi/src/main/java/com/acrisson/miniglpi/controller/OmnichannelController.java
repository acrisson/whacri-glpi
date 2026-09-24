package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.OmnichannelDtos.*;
import com.acrisson.miniglpi.service.OmnichannelIntegrationService;
import com.acrisson.miniglpi.service.OmnichannelService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/omnichannel")
@RequiredArgsConstructor
public class OmnichannelController {
    private final OmnichannelIntegrationService integrationService;
    private final OmnichannelService omnichannelService;

    @GetMapping("/empresas")
    public List<EmpresaResponse> empresas() {
        return integrationService.listarEmpresas();
    }

    @GetMapping("/integracoes")
    public List<IntegracaoResponse> integracoes() {
        return integrationService.listarIntegracoes();
    }

    @PostMapping("/integracoes")
    @ResponseStatus(HttpStatus.CREATED)
    public IntegracaoResponse criarIntegracao(@Valid @RequestBody IntegracaoRequest request) {
        return integrationService.salvarIntegracao(null, request);
    }

    @PutMapping("/integracoes/{id}")
    public IntegracaoResponse atualizarIntegracao(@PathVariable Long id, @Valid @RequestBody IntegracaoRequest request) {
        return integrationService.salvarIntegracao(id, request);
    }

    @PostMapping("/integracoes/{id}/ativar")
    public IntegracaoResponse ativar(@PathVariable Long id) {
        return integrationService.ativar(id);
    }

    @PostMapping("/integracoes/{id}/pausar")
    public IntegracaoResponse pausar(@PathVariable Long id) {
        return integrationService.pausar(id);
    }

    @DeleteMapping("/integracoes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void excluir(@PathVariable Long id) {
        integrationService.excluir(id);
    }

    @GetMapping("/conversas")
    public List<ConversaResumo> conversas() {
        return omnichannelService.listarConversas();
    }

    @GetMapping("/conversas/{id}")
    public ConversaDetalhe conversa(@PathVariable Long id) {
        return omnichannelService.buscarConversa(id);
    }

    @PostMapping("/conversas/{id}/respostas")
    public ConversaDetalhe responder(
            @PathVariable Long id,
            @Valid @RequestBody RespostaRequest request,
            Authentication authentication
    ) {
        return omnichannelService.responder(id, request.texto(), authentication == null ? null : authentication.getName());
    }

    @PostMapping("/conversas/{id}/encerrar")
    public ConversaDetalhe encerrar(@PathVariable Long id) {
        return omnichannelService.encerrar(id);
    }
}
