package com.acrisson.miniglpi.security;
import com.acrisson.miniglpi.model.ChamadoAnexo;
import org.junit.jupiter.api.Test;
import java.util.Base64;
import static org.junit.jupiter.api.Assertions.*;
class AttachmentPolicyTest {
    private ChamadoAnexo file(String name,String mime,String content) { return ChamadoAnexo.builder().nomeArquivo(name).tipoConteudo(mime).dados(Base64.getEncoder().encodeToString(content.getBytes())).build(); }
    @Test void rejectsExecutableRenamedAsPdf() { assertThrows(IllegalArgumentException.class,()->AttachmentPolicy.validate(file("documento.pdf","application/pdf","MZ executable"))); }
    @Test void rejectsPathTraversal() { assertThrows(IllegalArgumentException.class,()->AttachmentPolicy.validate(file("../documento.pdf","application/pdf","%PDF-1.7"))); }
    @Test void rejectsActiveHtml() { assertThrows(IllegalArgumentException.class,()->AttachmentPolicy.validate(file("pagina.html","text/html","<script>alert(1)</script>"))); }
    @Test void acceptsPdfSignature() { assertDoesNotThrow(()->AttachmentPolicy.validate(file("documento.pdf","application/pdf","%PDF-1.7"))); }
    @Test void rejectsExistingAttachmentId() { var attachment=file("documento.pdf","application/pdf","%PDF-1.7"); attachment.setId(99L); assertThrows(IllegalArgumentException.class,()->AttachmentPolicy.validate(attachment)); }
}
