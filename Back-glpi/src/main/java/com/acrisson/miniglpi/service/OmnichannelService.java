package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.dto.OmnichannelDtos.*;
import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import com.acrisson.miniglpi.tenant.TenantContext;

@Service
@RequiredArgsConstructor
public class OmnichannelService {
    private final ContatoExternoRepository contatoRepository;
    private final ConversaOmnichannelRepository conversaRepository;
    private final MensagemOmnichannelRepository mensagemRepository;
    private final ChamadoService chamadoService;
    private final OmnichannelOutboundService outboundService;

    public record InboundEvent(
            String providerMessageId,
            String externalThreadId,
            String senderId,
            String senderName,
            String senderAddress,
            String subject,
            String text,
            LocalDateTime timestamp
    ) {}

    @Transactional
    public boolean receber(CanalIntegracao integracao, InboundEvent event) {
        if (isBlank(event.providerMessageId()) || isBlank(event.senderId()) || isBlank(event.text())) return false;
        if (mensagemRepository.existsByIntegracaoIdAndProviderMessageId(integracao.getId(), event.providerMessageId())) return false;

        ContatoExterno contato = contatoRepository.findByEmpresaIdAndTipoAndExternalId(
                integracao.getEmpresa().getId(), integracao.getTipo(), event.senderId()
        ).orElseGet(() -> ContatoExterno.builder()
                .empresa(integracao.getEmpresa())
                .tipo(integracao.getTipo())
                .externalId(event.senderId())
                .build());
        if (!isBlank(event.senderName())) contato.setNome(event.senderName().trim());
        if (!isBlank(event.senderAddress())) contato.setEndereco(event.senderAddress().trim());
        if (isBlank(contato.getNome())) contato.setNome(event.senderId());
        if (isBlank(contato.getEndereco())) contato.setEndereco(event.senderId());
        contato = contatoRepository.save(contato);

        String threadId = isBlank(event.externalThreadId()) ? event.senderId() : event.externalThreadId();
        ContatoExterno contatoFinal = contato;
        ConversaOmnichannel conversa = conversaRepository
                .findFirstByIntegracaoIdAndExternalThreadIdAndAbertaTrue(integracao.getId(), threadId)
                .or(() -> conversaRepository.findFirstByIntegracaoIdAndContatoIdAndAbertaTrueOrderByLastMessageAtDesc(integracao.getId(), contatoFinal.getId()))
                .orElse(null);

        boolean novaConversa = conversa == null;
        if (novaConversa) {
            Chamado chamado = Chamado.builder()
                    .titulo(buildTitulo(integracao.getTipo(), contato.getNome(), event.subject()))
                    .descricao(limit(event.text(), 2000))
                    .prioridade(Prioridade.MEDIA)
                    .status(StatusChamado.ABERTO)
                    .origemCanal(integracao.getTipo())
                    .contatoExterno(contato.getEndereco())
                    .conversaExternaId(threadId)
                    .build();
            chamado = chamadoService.criar(chamado);
            conversa = ConversaOmnichannel.builder()
                    .empresa(integracao.getEmpresa())
                    .integracao(integracao)
                    .contato(contato)
                    .chamado(chamado)
                    .externalThreadId(threadId)
                    .aberta(true)
                    .lastMessageAt(timestamp(event.timestamp()))
                    .build();
        } else {
            ChamadoComentario comentario = ChamadoComentario.builder()
                    .mensagem(limit(event.text(), 2000))
                    .autorNome(contato.getNome())
                    .autorRole("CONTATO_" + integracao.getTipo().name())
                    .build();
            chamadoService.adicionarComentario(conversa.getChamado().getId(), comentario);
            conversa.setLastMessageAt(timestamp(event.timestamp()));
        }
        conversa = conversaRepository.save(conversa);

        mensagemRepository.save(MensagemOmnichannel.builder()
                .conversa(conversa)
                .integracao(integracao)
                .direcao(DirecaoMensagem.ENTRADA)
                .providerMessageId(event.providerMessageId())
                .texto(limit(event.text(), 8000))
                .providerTimestamp(timestamp(event.timestamp()))
                .status(StatusMensagemCanal.RECEBIDA)
                .build());
        integracao.setLastSyncAt(LocalDateTime.now());
        RealtimeWebSocket.publish("omnichannel", novaConversa ? "created" : "message");
        RealtimeWebSocket.publish("chamados", novaConversa ? "created" : "comment");
        return true;
    }

    @Transactional(readOnly = true)
    public List<ConversaResumo> listarConversas() {
        return conversaRepository.findAllByEmpresaIdOrderByLastMessageAtDesc(TenantContext.requireId()).stream().map(this::toResumo).toList();
    }

    @Transactional(readOnly = true)
    public ConversaDetalhe buscarConversa(Long id) {
        ConversaOmnichannel conversa = buscar(id);
        List<MensagemResponse> mensagens = mensagemRepository.findByConversaIdOrderByProviderTimestampAsc(id)
                .stream().map(this::toResponse).toList();
        return new ConversaDetalhe(toResumo(conversa), mensagens);
    }

    @Transactional
    public ConversaDetalhe responder(Long id, String texto, String autorNome) {
        ConversaOmnichannel conversa = buscar(id);
        String mensagemTexto = texto == null ? "" : texto.trim();
        if (mensagemTexto.isBlank()) throw new com.acrisson.miniglpi.exception.BusinessException("A resposta não pode estar vazia");
        if (!conversa.isAberta()) throw new com.acrisson.miniglpi.exception.BusinessException("Esta conversa está encerrada. Abra uma nova conversa para responder.");

        MensagemOmnichannel mensagem = MensagemOmnichannel.builder()
                .conversa(conversa)
                .integracao(conversa.getIntegracao())
                .direcao(DirecaoMensagem.SAIDA)
                .providerMessageId("local-" + UUID.randomUUID())
                .texto(limit(mensagemTexto, 8000))
                .providerTimestamp(LocalDateTime.now())
                .status(StatusMensagemCanal.PENDENTE)
                .build();
        try {
            String providerId = outboundService.enviar(conversa.getIntegracao(), conversa.getContato().getEndereco(), mensagemTexto);
            mensagem.setProviderMessageId(providerId);
            mensagem.setStatus(StatusMensagemCanal.ENVIADA);
            ChamadoComentario comentario = ChamadoComentario.builder()
                    .mensagem(limit(mensagemTexto, 2000))
                    .autorNome(isBlank(autorNome) ? "Equipe WHACRI" : autorNome)
                    .autorRole("TECNICO")
                    .build();
            chamadoService.adicionarComentario(conversa.getChamado().getId(), comentario);
        } catch (Exception exception) {
            mensagem.setStatus(StatusMensagemCanal.ERRO);
            mensagem.setErro(limit(exception.getMessage(), 1000));
        }
        mensagemRepository.save(mensagem);
        conversa.setLastMessageAt(mensagem.getProviderTimestamp());
        conversaRepository.save(conversa);
        RealtimeWebSocket.publish("omnichannel", "message");
        return buscarConversa(id);
    }

    @Transactional
    public ConversaDetalhe encerrar(Long id) {
        ConversaOmnichannel conversa = buscar(id);
        conversa.setAberta(false);
        conversaRepository.save(conversa);
        RealtimeWebSocket.publish("omnichannel", "closed");
        return buscarConversa(id);
    }

    private ConversaOmnichannel buscar(Long id) {
        ConversaOmnichannel conversa = conversaRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Conversa não encontrada"));
        if (!TenantContext.requireId().equals(conversa.getEmpresa().getId())) {
            throw new ResourceNotFoundException("Conversa não encontrada");
        }
        return conversa;
    }

    private ConversaResumo toResumo(ConversaOmnichannel item) {
        List<MensagemOmnichannel> mensagens = mensagemRepository.findByConversaIdOrderByProviderTimestampAsc(item.getId());
        String ultima = mensagens.isEmpty() ? "" : mensagens.get(mensagens.size() - 1).getTexto();
        return new ConversaResumo(
                item.getId(), item.getChamado() == null ? null : item.getChamado().getId(),
                item.getIntegracao().getTipo(), item.getIntegracao().getNome(), item.getContato().getNome(),
                item.getContato().getEndereco(), ultima, item.getLastMessageAt(), item.isAberta()
        );
    }

    private MensagemResponse toResponse(MensagemOmnichannel item) {
        return new MensagemResponse(item.getId(), item.getDirecao(), item.getProviderMessageId(), item.getTexto(),
                item.getProviderTimestamp(), item.getStatus(), item.getErro());
    }

    private String buildTitulo(CanalTipo tipo, String contato, String subject) {
        String label = switch (tipo) {
            case WHATSAPP -> "WhatsApp";
            case INSTAGRAM -> "Instagram";
            case GMAIL -> "Gmail";
            case MICROSOFT -> "Microsoft";
            case IMAP -> "E-mail";
        };
        String detail = !isBlank(subject) ? subject.trim() : contato;
        return limit("[" + label + "] " + detail, 255);
    }

    public static LocalDateTime fromEpoch(long value) {
        if (value <= 0) return LocalDateTime.now();
        long millis = value > 10_000_000_000L ? value : value * 1000;
        return LocalDateTime.ofInstant(Instant.ofEpochMilli(millis), ZoneId.systemDefault());
    }

    private LocalDateTime timestamp(LocalDateTime value) { return value == null ? LocalDateTime.now() : value; }
    private boolean isBlank(String value) { return value == null || value.isBlank(); }
    private String limit(String value, int size) {
        if (value == null) return "";
        return value.length() <= size ? value : value.substring(0, size);
    }
}
