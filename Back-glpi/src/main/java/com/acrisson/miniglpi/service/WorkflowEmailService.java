package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.model.WorkflowTask;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import com.acrisson.miniglpi.tenant.TenantContext;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class WorkflowEmailService {
    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final UsuarioRepository usuarioRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.mail.workflow.enabled:false}")
    private boolean enabled;

    @Value("${spring.mail.username:}")
    private String from;

    @Value("${app.mail.workflow.start-recipients:}")
    private String configuredStartRecipients;

    public void enviarEmailTeste(String destinatario) {
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            System.out.println("[Workflows] Teste de e-mail nao enviado: JavaMailSender nao configurado.");
            return;
        }

        String recipient = destinatario != null && !destinatario.isBlank()
                ? destinatario.trim()
                : primeiroEmailConfigurado();

        if (recipient == null || recipient.isBlank()) {
            System.out.println("[Workflows] Teste de e-mail nao enviado: nenhum destinatario configurado.");
            return;
        }

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            if (from != null && !from.isBlank()) {
                helper.setFrom(from.trim());
            }
            helper.setTo(recipient);
            helper.setSubject("Teste de e-mail - Workflows");
            helper.setText("""
                    <div style="font-family:Arial,sans-serif">
                      <h2>Teste de e-mail dos Workflows</h2>
                      <p>Se voce recebeu esta mensagem, o SMTP esta funcionando.</p>
                    </div>
                    """, true);
            mailSender.send(message);
            System.out.println("[Workflows] Teste de e-mail enviado para " + recipient);
        } catch (Exception error) {
            System.out.println("[Workflows] Falha no teste de e-mail para " + recipient + ": " + error.getMessage());
        }
    }

    public void notificarChegadaDaTarefa(WorkflowTask task) {
        if (!enabled || task == null || task.getInstance() == null || task.getStep() == null) {
            System.out.println("[Workflows] E-mail nao enviado: envio desativado ou tarefa incompleta.");
            return;
        }

        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            System.out.println("[Workflows] E-mail nao enviado: JavaMailSender nao configurado.");
            return;
        }

        Set<String> recipients = buscarDestinatarios(task);
        recipients.addAll(buscarDestinatariosConfiguradosNoInicio(task));
        if (recipients.isEmpty()) {
            System.out.println("[Workflows] Nenhum e-mail encontrado para o setor: " + setorDaTarefa(task));
            return;
        }

        try {
            System.out.println("[Workflows] Enviando e-mail da tarefa #" + task.getId() + " para " + String.join(", ", recipients));
            Map<String, Object> formData = lerFormData(task);
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            if (from != null && !from.isBlank()) {
                helper.setFrom(from.trim());
            }
            helper.setTo(recipients.toArray(String[]::new));
            helper.setSubject("Workflow #" + task.getInstance().getId() + " - " + task.getInstance().getTitulo());
            helper.setText(montarHtmlProcesso(task, formData), true);
            anexarArquivos(helper, formData);
            mailSender.send(message);
            System.out.println("[Workflows] E-mail da tarefa #" + task.getId() + " enviado com sucesso.");
        } catch (Exception error) {
            System.out.println("[Workflows] Nao foi possivel enviar e-mail da tarefa #" + task.getId() + ": " + error.getMessage());
        }
    }

    private Set<String> buscarDestinatarios(WorkflowTask task) {
        Set<String> recipients = new LinkedHashSet<>();

        if (task.getAssignedUser() != null && emailValido(task.getAssignedUser())) {
            recipients.add(task.getAssignedUser().getEmail());
            return recipients;
        }

        String setor = normalizar(setorDaTarefa(task));
        String assignedRole = normalizar(task.getAssignedRole());
        List<Usuario> usuarios = usuarioRepository.findAllByEmpresaIdOrderByNomeAsc(TenantContext.requireId());

        for (Usuario usuario : usuarios) {
            if (!emailValido(usuario) || Boolean.FALSE.equals(usuario.getAtivo())) {
                continue;
            }

            String cargo = normalizar(usuario.getCargo());
            String role = usuario.getRole() != null ? normalizar(usuario.getRole().name()) : "";
            boolean setorIgual = !setor.isBlank() && (setor.equals(cargo) || setor.contains(cargo) || cargo.contains(setor));
            boolean roleIgual = !assignedRole.isBlank() && assignedRole.equals(role);
            boolean tecnicoPorSetor = usuario.getRole() == Role.TECNICO && setorIgual;

            if (setorIgual || roleIgual || tecnicoPorSetor) {
                recipients.add(usuario.getEmail());
            }
        }

        return recipients;
    }

    private Set<String> buscarDestinatariosConfiguradosNoInicio(WorkflowTask task) {
        Set<String> recipients = new LinkedHashSet<>();
        adicionarEmails(recipients, configuredStartRecipients);

        Map<String, Object> formData = lerFormData(task);
        Object notificationEmails = formData.get("notificationEmails");
        if (notificationEmails instanceof Collection<?> collection) {
            for (Object item : collection) {
                adicionarEmails(recipients, item);
            }
        } else {
            adicionarEmails(recipients, notificationEmails);
        }

        return recipients;
    }

    private Map<String, Object> lerFormData(WorkflowTask task) {
        try {
            String json = task.getInstance().getFormDataJson();
            if (json == null || json.isBlank()) {
                return new LinkedHashMap<>();
            }
            return objectMapper.readValue(json, MAP_TYPE);
        } catch (Exception ignored) {
            return new LinkedHashMap<>();
        }
    }

    private String montarHtmlProcesso(WorkflowTask task, Map<String, Object> formData) {
        Object rota = formData.get("rota");
        Object history = formData.get("history");
        return """
                <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.45">
                  <h2 style="margin:0 0 8px">Workflow #%s</h2>
                  <p style="margin:0 0 16px;color:#475569">O processo chegou para o setor <strong>%s</strong>.</p>

                  <table style="border-collapse:collapse;width:100%%;margin-bottom:16px">
                    %s
                    %s
                    %s
                    %s
                    %s
                    %s
                  </table>

                  <h3 style="margin:18px 0 8px">Descricao / instrucoes</h3>
                  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;white-space:pre-wrap">%s</div>

                  <h3 style="margin:18px 0 8px">Rota do processo</h3>
                  <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px">%s</div>

                  <h3 style="margin:18px 0 8px">Historico</h3>
                  %s

                  <p style="margin-top:18px;color:#475569">Acesse o sistema para ver detalhes, anexos e concluir a etapa.</p>
                </div>
                """.formatted(
                task.getInstance().getId(),
                escapeHtml(setorDaTarefa(task)),
                linha("Titulo", task.getInstance().getTitulo()),
                linha("Etapa atual", task.getStep().getNome()),
                linha("Setor responsavel", setorDaTarefa(task)),
                linha("Solicitante", task.getInstance().getSolicitante() != null ? task.getInstance().getSolicitante().getNome() : ""),
                linha("E-mail do solicitante", task.getInstance().getSolicitante() != null ? task.getInstance().getSolicitante().getEmail() : ""),
                linha("Business key", task.getInstance().getBusinessKey()),
                escapeHtml(String.valueOf(formData.getOrDefault("descricao", "Sem descricao informada."))),
                escapeHtml(formatarRota(rota)),
                montarHistorico(history)
        );
    }

    private String linha(String label, Object value) {
        String text = String.valueOf(value == null ? "" : value).trim();
        if (text.isBlank()) {
            return "";
        }
        return """
                <tr>
                  <td style="border:1px solid #e2e8f0;background:#f8fafc;padding:8px;font-weight:bold;width:180px">%s</td>
                  <td style="border:1px solid #e2e8f0;padding:8px">%s</td>
                </tr>
                """.formatted(escapeHtml(label), escapeHtml(text));
    }

    private String formatarRota(Object rota) {
        if (rota instanceof Collection<?> collection) {
            return String.join(" -> ", collection.stream().map(String::valueOf).toList());
        }
        String text = String.valueOf(rota == null ? "" : rota).trim();
        return text.isBlank() ? "Rota nao informada" : text;
    }

    private String montarHistorico(Object history) {
        if (!(history instanceof Collection<?> collection) || collection.isEmpty()) {
            return "<div style=\"color:#64748b\">Sem historico registrado.</div>";
        }
        StringBuilder html = new StringBuilder();
        for (Object item : collection) {
            if (!(item instanceof Map<?, ?> map)) {
                continue;
            }
            html.append("""
                    <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:8px;background:#fff">
                      <strong>%s - %s</strong><br>
                      <span style="color:#64748b">%s por %s</span><br>
                      <span>%s</span>
                    </div>
                    """.formatted(
                    escapeHtml(valorMapa(map, "action")),
                    escapeHtml(valorMapa(map, "step")),
                    escapeHtml(valorMapa(map, "at")),
                    escapeHtml(valorMapa(map, "actor")),
                    escapeHtml(valorMapa(map, "comment"))
            ));
        }
        return html.toString();
    }

    private String valorMapa(Map<?, ?> map, String key) {
        Object value = map.get(key);
        if (value == null && "actor".equals(key)) {
            return "sistema";
        }
        return String.valueOf(value == null ? "" : value);
    }

    private void anexarArquivos(MimeMessageHelper helper, Map<String, Object> formData) throws Exception {
        List<EmailAttachment> attachments = new ArrayList<>();
        adicionarAnexo(attachments, formData.get("initialAttachmentName"), formData.get("initialAttachmentData"));

        Object history = formData.get("history");
        if (history instanceof Collection<?> collection) {
            for (Object item : collection) {
                if (item instanceof Map<?, ?> map) {
                    adicionarAnexo(attachments, map.get("attachmentName"), map.get("attachmentData"));
                }
            }
        }

        for (EmailAttachment attachment : attachments) {
            helper.addAttachment(attachment.name(), new ByteArrayResource(attachment.bytes()), attachment.contentType());
        }
    }

    private void adicionarAnexo(List<EmailAttachment> attachments, Object nameValue, Object dataValue) {
        String name = String.valueOf(nameValue == null ? "" : nameValue).trim();
        String data = String.valueOf(dataValue == null ? "" : dataValue).trim();
        if (name.isBlank() || data.isBlank() || !data.startsWith("data:")) {
            return;
        }

        try {
            int commaIndex = data.indexOf(',');
            String header = data.substring(5, commaIndex);
            String contentType = header.split(";")[0];
            byte[] bytes = Base64.getDecoder().decode(data.substring(commaIndex + 1));
            attachments.add(new EmailAttachment(name, contentType, bytes));
        } catch (Exception error) {
            System.out.println("[Workflows] Anexo ignorado no e-mail: " + name);
        }
    }

    private String escapeHtml(Object value) {
        return String.valueOf(value == null ? "" : value)
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#039;");
    }

    private record EmailAttachment(String name, String contentType, byte[] bytes) {
    }

    private void adicionarEmails(Set<String> recipients, Object value) {
        String text = String.valueOf(value == null ? "" : value).trim();
        if (text.isBlank()) {
            return;
        }

        for (String email : text.split("[,;]")) {
            String cleanEmail = email.trim();
            if (cleanEmail.contains("@")) {
                recipients.add(cleanEmail);
            }
        }
    }

    private String primeiroEmailConfigurado() {
        Set<String> emails = new LinkedHashSet<>();
        adicionarEmails(emails, configuredStartRecipients);
        return emails.stream().findFirst().orElse(from);
    }

    private String setorDaTarefa(WorkflowTask task) {
        if (task.getAssignedGroup() != null && !task.getAssignedGroup().isBlank()) {
            return task.getAssignedGroup();
        }
        if (task.getAssignedRole() != null && !task.getAssignedRole().isBlank()) {
            return task.getAssignedRole();
        }
        if (task.getStep().getResponsavelValor() != null && !task.getStep().getResponsavelValor().isBlank()) {
            return task.getStep().getResponsavelValor();
        }
        return task.getStep().getNome();
    }

    private boolean emailValido(Usuario usuario) {
        return usuario != null && usuario.getEmail() != null && usuario.getEmail().contains("@");
    }

    private String normalizar(String value) {
        return Normalizer.normalize(String.valueOf(value == null ? "" : value), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .trim()
                .toLowerCase();
    }
}
