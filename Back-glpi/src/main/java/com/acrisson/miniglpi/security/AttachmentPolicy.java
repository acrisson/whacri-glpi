package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.model.ChamadoAnexo;
import java.util.Base64;
import java.util.Locale;

public final class AttachmentPolicy {
    private AttachmentPolicy() {}
    public static void validate(ChamadoAnexo file) {
        if (file.getId() != null) throw new IllegalArgumentException("Não reutilize IDs de anexos no envio de arquivos");
        String name = file.getNomeArquivo();
        if (name == null || name.isBlank() || name.length() > 180 || name.contains("/") || name.contains("\\") || name.contains("..") || name.chars().anyMatch(c -> c < 32)) {
            throw new IllegalArgumentException("Nome de arquivo inválido");
        }
        String data = file.getDados();
        if (data == null || data.length() > 14_000_000) throw new IllegalArgumentException("Anexo excede 10 MB");
        String encoded = data;
        String mime = file.getTipoConteudo();
        if (data.startsWith("data:")) {
            int separator = data.indexOf(";base64,");
            if (separator < 0 || !data.substring(5, separator).equals(mime)) throw new IllegalArgumentException("Formato de anexo inválido");
            encoded = data.substring(separator + 8);
        }
        byte[] bytes;
        try { bytes = Base64.getDecoder().decode(encoded); }
        catch (IllegalArgumentException ex) { throw new IllegalArgumentException("Conteúdo do anexo inválido"); }
        if (bytes.length == 0 || bytes.length > 10 * 1024 * 1024) throw new IllegalArgumentException("Anexo deve conter entre 1 byte e 10 MB");
        String lower = name.toLowerCase(Locale.ROOT);
        boolean valid = ("application/pdf".equals(mime) && lower.endsWith(".pdf") && starts(bytes, 37,80,68,70,45))
            || ("image/png".equals(mime) && lower.endsWith(".png") && starts(bytes,137,80,78,71,13,10,26,10))
            || ("image/jpeg".equals(mime) && (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) && starts(bytes,255,216,255))
            || ("text/plain".equals(mime) && lower.endsWith(".txt") && new String(bytes, java.nio.charset.StandardCharsets.UTF_8).indexOf('\0') < 0);
        if (!valid) throw new IllegalArgumentException("Envie PDF, PNG, JPEG ou TXT com conteúdo compatível com o tipo informado");
    }
    private static boolean starts(byte[] bytes, int... prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i=0; i<prefix.length; i++) if ((bytes[i] & 255) != prefix[i]) return false;
        return true;
    }
}
